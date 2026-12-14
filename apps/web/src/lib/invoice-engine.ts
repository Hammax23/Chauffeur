import "server-only";
import prisma from "@/lib/prisma";
import {
  buildCreditNoteSnapshot,
  buildStandardFareSnapshot,
  buildStandaloneSnapshot,
  buildSupplementSnapshot,
  type ReservationInvoiceSource,
  type StandaloneInvoiceInput,
} from "@/lib/invoice-snapshot";
import { buildInvoicePdfBuffer, invoicePdfFileName } from "@/lib/invoice-pdf";
import { uploadInvoicePdf, isInvoiceStorageConfigured } from "@/lib/invoice-storage";
import {
  sendTransactionalEmail,
  isEmailConfigured,
  parseEmailList,
} from "@/lib/email-delivery";
import { buildInvoiceEmailHtml } from "@/lib/invoice-email";
import { invoiceOpenPixelUrl } from "@/lib/invoice-view";
import type { InvoiceFareSnapshot, InvoiceJobType } from "@/lib/invoice-types";
import { roundMoney } from "@/lib/invoice-types";
import { syncInvoiceToQuickBooks } from "@/lib/integrations/quickbooks";
import { syncInvoiceToDropbox } from "@/lib/integrations/dropbox";

const TORONTO_TZ = "America/Toronto";

function torontoYear(d = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TORONTO_TZ,
    year: "numeric",
  }).formatToParts(d);
  return Number(parts.find((p) => p.type === "year")?.value || d.getFullYear());
}

async function allocateInvoiceNumber(
  tx: Omit<typeof prisma, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">
): Promise<string> {
  const year = torontoYear();
  const id = `INV-${year}`;
  await tx.invoiceSequence.upsert({
    where: { year },
    create: { id, year, lastNumber: 0 },
    update: {},
  });
  const current = await tx.invoiceSequence.update({
    where: { year },
    data: { lastNumber: { increment: 1 } },
  });
  return `INV-${year}-${String(current.lastNumber).padStart(6, "0")}`;
}

async function writeBillingAudit(opts: {
  actor: string;
  adminId?: string | null;
  action: string;
  invoiceId?: string | null;
  bookingId?: string | null;
  meta?: Record<string, unknown>;
}) {
  try {
    await prisma.billingAuditLog.create({
      data: {
        actor: opts.actor,
        adminId: opts.adminId || null,
        action: opts.action,
        invoiceId: opts.invoiceId || null,
        bookingId: opts.bookingId || null,
        metaJson: opts.meta ? JSON.stringify(opts.meta) : null,
      },
    });
  } catch (e) {
    console.error("[billing-audit]", e);
  }
}

async function enqueueJobs(invoiceId: string, types: InvoiceJobType[]) {
  for (const type of types) {
    const uniqueKey = `${invoiceId}:${type}`;
    try {
      await prisma.invoiceJob.upsert({
        where: { uniqueKey },
        create: {
          invoiceId,
          type,
          status: "PENDING",
          uniqueKey,
          nextAttemptAt: new Date(),
        },
        update: {},
      });
    } catch (e) {
      console.error("[invoice-engine] enqueue", type, e);
    }
  }
}

export function parseSnapshot(json: string): InvoiceFareSnapshot {
  return JSON.parse(json) as InvoiceFareSnapshot;
}

/** Company on the linked booking, for business trips only. */
async function bookingCompanyName(reservationId?: string | null): Promise<string | undefined> {
  if (!reservationId) return undefined;
  const r = await prisma.reservation.findUnique({
    where: { id: reservationId },
    select: { tripPurpose: true, companyName: true },
  });
  return r?.tripPurpose === "BUSINESS" ? r.companyName || undefined : undefined;
}

async function loadReservationSource(reservationId: string): Promise<ReservationInvoiceSource | null> {
  const r = await prisma.reservation.findUnique({ where: { id: reservationId } });
  if (!r) return null;
  return r as unknown as ReservationInvoiceSource;
}

/**
 * Idempotent: one STANDARD invoice per paid reservation.
 * Safe to call from website, app, and Stripe webhook.
 */
export async function ensureStandardInvoiceForReservation(
  reservationId: string,
  opts?: { actor?: string }
): Promise<{ invoiceId: string; created: boolean; invoiceNumber: string } | null> {
  const existing = await prisma.invoice.findFirst({
    where: { reservationId, kind: "STANDARD", revision: 0 },
    select: { id: true, invoiceNumber: true },
  });
  if (existing) {
    return {
      invoiceId: existing.id,
      created: false,
      invoiceNumber: existing.invoiceNumber,
    };
  }

  const r = await loadReservationSource(reservationId);
  if (!r) return null;

  const pay = String(r.paymentStatus || "").toUpperCase();
  if (pay !== "PAID") {
    // Cash / unpaid: do not auto-issue tax invoice as paid sales receipt.
    return null;
  }

  const snapshot = buildStandardFareSnapshot(r, { kind: "STANDARD", revision: 0 });
  const actor = opts?.actor || "system";

  try {
    const created = await prisma.$transaction(async (tx) => {
      // Re-check inside transaction
      const again = await tx.invoice.findFirst({
        where: { reservationId, kind: "STANDARD", revision: 0 },
      });
      if (again) return { row: again, created: false as const };

      const invoiceNumber = await allocateInvoiceNumber(tx as any);
      const row = await tx.invoice.create({
        data: {
          invoiceNumber,
          kind: "STANDARD",
          status: "ISSUED",
          reservationId,
          bookingId: r.bookingId,
          source: "RESERVATION",
          revision: 0,
          snapshotJson: JSON.stringify(snapshot),
          subtotal: snapshot.subtotal,
          discountAmount: snapshot.discountAmount,
          hst: snapshot.hst,
          gratuity: snapshot.gratuity,
          total: snapshot.total,
          customerName: snapshot.customer.name,
          customerEmail: snapshot.customer.email,
          customerPhone: snapshot.customer.phone || null,
          stripePaymentIntentId: snapshot.stripePaymentIntentId,
          createdByActor: actor,
          emailStatus: "PENDING",
          qbSyncStatus: "PENDING",
          dropboxSyncStatus: "PENDING",
        },
      });
      return { row, created: true as const };
    });

    if (created.created) {
      await enqueueJobs(created.row.id, ["EMAIL", "QBO_SYNC", "DROPBOX_SYNC"]);
      await writeBillingAudit({
        actor,
        action: "INVOICE_ISSUED",
        invoiceId: created.row.id,
        bookingId: r.bookingId,
        meta: { invoiceNumber: created.row.invoiceNumber, kind: "STANDARD" },
      });
      // Process outbox promptly (best-effort; cron can retry).
      void processInvoiceJobs(created.row.id).catch((e) =>
        console.error("[invoice-engine] process jobs", e)
      );
    }

    return {
      invoiceId: created.row.id,
      created: created.created,
      invoiceNumber: created.row.invoiceNumber,
    };
  } catch (e: unknown) {
    // Unique race — fetch winner
    const winner = await prisma.invoice.findFirst({
      where: { reservationId, kind: "STANDARD", revision: 0 },
    });
    if (winner) {
      return {
        invoiceId: winner.id,
        created: false,
        invoiceNumber: winner.invoiceNumber,
      };
    }
    console.error("[invoice-engine] ensureStandardInvoiceForReservation", e);
    throw e;
  }
}

/** Supplemental invoice when a fare adjustment becomes PAID. */
export async function ensureSupplementInvoiceForAdjustment(
  fareAdjustmentId: string,
  opts?: { actor?: string }
): Promise<{ invoiceId: string; created: boolean } | null> {
  const existing = await prisma.invoice.findUnique({
    where: { fareAdjustmentId },
  });
  if (existing) return { invoiceId: existing.id, created: false };

  const adj = await prisma.fareAdjustment.findUnique({ where: { id: fareAdjustmentId } });
  if (!adj || String(adj.status).toUpperCase() !== "PAID") return null;

  const r = await loadReservationSource(adj.reservationId);
  if (!r) return null;

  const snapshot = buildSupplementSnapshot(r, adj);
  const actor = opts?.actor || "system";

  try {
    const invoiceNumberBase = await prisma.$transaction(async (tx) => {
      const again = await tx.invoice.findUnique({ where: { fareAdjustmentId } });
      if (again) return { row: again, created: false as const };
      const invoiceNumber = `${await allocateInvoiceNumber(tx as any)}-S`;
      const row = await tx.invoice.create({
        data: {
          invoiceNumber,
          kind: "SUPPLEMENT",
          status: "ISSUED",
          reservationId: adj.reservationId,
          bookingId: adj.bookingId,
          source: "RESERVATION",
          fareAdjustmentId: adj.id,
          revision: 0,
          snapshotJson: JSON.stringify(snapshot),
          subtotal: snapshot.subtotal,
          discountAmount: 0,
          hst: snapshot.hst,
          gratuity: 0,
          total: snapshot.total,
          customerName: snapshot.customer.name,
          customerEmail: snapshot.customer.email,
          customerPhone: snapshot.customer.phone || null,
          stripePaymentIntentId: adj.stripePaymentIntentId,
          createdByActor: actor,
        },
      });
      return { row, created: true as const };
    });

    if (invoiceNumberBase.created) {
      await enqueueJobs(invoiceNumberBase.row.id, ["EMAIL", "QBO_SYNC", "DROPBOX_SYNC"]);
      await writeBillingAudit({
        actor,
        action: "SUPPLEMENT_ISSUED",
        invoiceId: invoiceNumberBase.row.id,
        bookingId: adj.bookingId,
        meta: { fareAdjustmentId, invoiceNumber: invoiceNumberBase.row.invoiceNumber },
      });
      void processInvoiceJobs(invoiceNumberBase.row.id).catch(() => {});
    }
    return {
      invoiceId: invoiceNumberBase.row.id,
      created: invoiceNumberBase.created,
    };
  } catch (e) {
    const winner = await prisma.invoice.findUnique({ where: { fareAdjustmentId } });
    if (winner) return { invoiceId: winner.id, created: false };
    throw e;
  }
}

/** Credit note after Stripe refund (owner-triggered money movement). */
export async function issueCreditNoteForRefund(opts: {
  reservationId: string;
  refundAmount: number;
  stripeRefundId?: string | null;
  actor?: string;
}): Promise<{ invoiceId: string; created: boolean } | null> {
  const standard = await prisma.invoice.findFirst({
    where: { reservationId: opts.reservationId, kind: "STANDARD", revision: 0 },
    orderBy: { createdAt: "asc" },
  });
  if (!standard) return null;

  if (opts.stripeRefundId) {
    const dup = await prisma.invoice.findFirst({
      where: { stripeRefundId: opts.stripeRefundId, kind: "CREDIT_NOTE" },
    });
    if (dup) return { invoiceId: dup.id, created: false };
  }

  const originalSnap = parseSnapshot(standard.snapshotJson);
  const refundAmount = roundMoney(opts.refundAmount);
  const snapshot = buildCreditNoteSnapshot(originalSnap, {
    refundAmount,
    stripeRefundId: opts.stripeRefundId,
    creditOfInvoiceNumber: standard.invoiceNumber,
  });
  const actor = opts.actor || "system";

  const creditNumber = `${standard.invoiceNumber}-C${Date.now().toString(36).slice(-4)}`;
  const row = await prisma.invoice.create({
    data: {
      invoiceNumber: creditNumber,
      kind: "CREDIT_NOTE",
      status: "ISSUED",
      reservationId: opts.reservationId,
      bookingId: standard.bookingId,
      source: "RESERVATION",
      parentInvoiceId: standard.id,
      revision: 0,
      snapshotJson: JSON.stringify(snapshot),
      subtotal: snapshot.subtotal,
      discountAmount: 0,
      hst: 0,
      gratuity: 0,
      total: snapshot.total,
      customerName: snapshot.customer.name,
      customerEmail: snapshot.customer.email,
      customerPhone: snapshot.customer.phone || null,
      stripePaymentIntentId: standard.stripePaymentIntentId,
      stripeRefundId: opts.stripeRefundId || null,
      createdByActor: actor,
    },
  });

  const fullCredit = refundAmount >= roundMoney(standard.total) - 0.01;
  await prisma.invoice.update({
    where: { id: standard.id },
    data: { status: fullCredit ? "CREDITED" : "PARTIALLY_CREDITED" },
  });

  await enqueueJobs(row.id, ["EMAIL", "QBO_SYNC", "DROPBOX_SYNC"]);
  await writeBillingAudit({
    actor,
    action: "CREDIT_NOTE_ISSUED",
    invoiceId: row.id,
    bookingId: standard.bookingId,
    meta: { refundAmount, stripeRefundId: opts.stripeRefundId, against: standard.invoiceNumber },
  });
  void processInvoiceJobs(row.id).catch(() => {});
  return { invoiceId: row.id, created: true };
}

async function ensurePdf(invoiceId: string): Promise<{ url: string; storageKey: string; buffer: Buffer }> {
  const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  const snapshot = parseSnapshot(inv.snapshotJson);
  const buffer = await buildInvoicePdfBuffer({
    invoiceNumber: inv.invoiceNumber,
    snapshot,
  });

  if (inv.pdfUrl && inv.pdfStorageKey) {
    return { url: inv.pdfUrl, storageKey: inv.pdfStorageKey, buffer };
  }

  if (!isInvoiceStorageConfigured()) {
    // Still allow emailing with in-memory attachment; mark storage pending via empty key.
    return { url: "", storageKey: "", buffer };
  }

  const uploaded = await uploadInvoicePdf({
    buffer,
    invoiceNumber: inv.invoiceNumber,
    bookingId: inv.bookingId,
  });
  await prisma.invoice.update({
    where: { id: invoiceId },
    data: { pdfUrl: uploaded.url, pdfStorageKey: uploaded.storageKey },
  });
  return { ...uploaded, buffer };
}

async function runEmailJob(invoiceId: string): Promise<void> {
  const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  if (!isEmailConfigured()) {
    throw new Error("Email provider not configured");
  }
  if (String(inv.status || "").toUpperCase() === "DRAFT") {
    throw new Error("Draft invoice email held until issued");
  }
  // Defense: never send held card / collect invoices (MANUAL or loaded RESERVATION).
  {
    const src = String(inv.source || "").toUpperCase();
    if (src === "MANUAL" || src === "RESERVATION") {
      const { manualInvoiceEmailHeld } = await import("@/lib/manual-invoice-payment");
      if (manualInvoiceEmailHeld(inv)) {
        throw new Error("Manual invoice email held until payment succeeds");
      }
    }
  }
  const { buffer } = await ensurePdf(invoiceId);
  const snapshot = parseSnapshot(inv.snapshotJson);
  const to = inv.customerEmail;
  if (!to) throw new Error("Customer email missing");

  const isCredit = inv.kind === "CREDIT_NOTE";
  const subject = isCredit
    ? `Credit note ${inv.invoiceNumber} — SARJ Worldwide`
    : `Invoice ${inv.invoiceNumber} from SARJ Chauffeur`;

  const html = buildInvoiceEmailHtml({
    invoiceNumber: inv.invoiceNumber,
    bookingId: inv.bookingId,
    snapshot,
    kind: inv.kind,
    openPixelUrl: invoiceOpenPixelUrl(inv.id),
  });

  const sent = await sendTransactionalEmail({
    to,
    subject,
    html,
    attachments: [
      {
        filename: invoicePdfFileName(inv.invoiceNumber),
        content: buffer,
        contentType: "application/pdf",
      },
    ],
    logLabel: "invoice-email",
  });
  if (!sent) throw new Error("Invoice email send failed");

  await prisma.invoice.update({
    where: { id: invoiceId },
    data: {
      emailStatus: "DONE",
      emailedAt: new Date(),
      status: inv.status === "ISSUED" ? "EMAILED" : inv.status,
    },
  });
}

/**
 * Emails an unpaid invoice with a payment button. Leaves the invoice's email status
 * alone, so the paid invoice still goes out after payment, and does not store the
 * PDF, so the saved copy is never the unpaid one.
 */
export async function sendInvoiceWithPayLink(opts: {
  invoiceId: string;
  toEmail: string;
  payUrl: string;
}): Promise<boolean> {
  const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: opts.invoiceId } });
  const snapshot = parseSnapshot(inv.snapshotJson);
  const buffer = await buildInvoicePdfBuffer({ invoiceNumber: inv.invoiceNumber, snapshot });
  return sendTransactionalEmail({
    to: opts.toEmail,
    subject: `Invoice ${inv.invoiceNumber} from SARJ Chauffeur`,
    html: buildInvoiceEmailHtml({
      invoiceNumber: inv.invoiceNumber,
      bookingId: inv.bookingId,
      snapshot,
      kind: inv.kind,
      payUrl: opts.payUrl,
      openPixelUrl: invoiceOpenPixelUrl(inv.id),
    }),
    attachments: [
      {
        filename: invoicePdfFileName(inv.invoiceNumber),
        content: buffer,
        contentType: "application/pdf",
      },
    ],
    logLabel: "invoice-payment-link",
  });
}

const MAX_RESENDS_PER_INVOICE = 8;

export async function resendInvoiceEmail(opts: {
  invoiceId: string;
  actor: string;
  adminId?: string | null;
  toEmail?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const inv = await prisma.invoice.findUnique({ where: { id: opts.invoiceId } });
  if (!inv) return { ok: false, error: "Invoice not found" };
  if (inv.resendCount >= MAX_RESENDS_PER_INVOICE) {
    return { ok: false, error: "Resend limit reached for this invoice" };
  }

  if (String(inv.status || "").toUpperCase() === "DRAFT") {
    return {
      ok: false,
      error: "Draft invoices cannot be emailed — issue or collect payment first",
    };
  }
  // Card / collect invoices: never email until Stripe marks snapshot PAID.
  {
    const src = String(inv.source || "").toUpperCase();
    if (src === "MANUAL" || src === "RESERVATION") {
      const { manualInvoiceEmailHeld } = await import("@/lib/manual-invoice-payment");
      if (manualInvoiceEmailHeld(inv)) {
        return {
          ok: false,
          error:
            "Payment not complete — invoice email is held until card payment succeeds",
        };
      }
    }
  }

  const alternate = opts.toEmail?.trim().toLowerCase() || "";
  const to = alternate || inv.customerEmail;
  if (!to || !to.includes("@")) return { ok: false, error: "Valid email required" };

  if (!isEmailConfigured()) return { ok: false, error: "Email not configured" };

  const { buffer } = await ensurePdf(inv.id);
  const snapshot = parseSnapshot(inv.snapshotJson);
  const isCredit = inv.kind === "CREDIT_NOTE";
  const sent = await sendTransactionalEmail({
    to,
    subject: isCredit
      ? `Credit note ${inv.invoiceNumber} — SARJ Worldwide (copy)`
      : `Invoice ${inv.invoiceNumber} from SARJ Chauffeur (copy)`,
    html: buildInvoiceEmailHtml({
      invoiceNumber: inv.invoiceNumber,
      bookingId: inv.bookingId,
      snapshot,
      kind: inv.kind,
      isCopy: true,
      openPixelUrl: invoiceOpenPixelUrl(inv.id),
    }),
    attachments: [
      {
        filename: invoicePdfFileName(inv.invoiceNumber),
        content: buffer,
        contentType: "application/pdf",
      },
    ],
    logLabel: "invoice-resend",
  });
  if (!sent) return { ok: false, error: "Send failed" };

  await prisma.invoice.update({
    where: { id: inv.id },
    data: {
      resendCount: { increment: 1 },
      lastResentAt: new Date(),
      resentTo: alternate && alternate !== inv.customerEmail.toLowerCase() ? alternate : null,
      emailStatus: "DONE",
      emailedAt: inv.emailedAt || new Date(),
    },
  });
  await writeBillingAudit({
    actor: opts.actor,
    adminId: opts.adminId,
    action: "INVOICE_RESEND",
    invoiceId: inv.id,
    bookingId: inv.bookingId,
    meta: { to, alternate: Boolean(alternate) },
  });
  return { ok: true };
}

async function markJob(
  jobId: string,
  status: "DONE" | "FAILED" | "PENDING",
  lastError?: string | null
) {
  await prisma.invoiceJob.update({
    where: { id: jobId },
    data: {
      status,
      lastError: lastError || null,
      attempts: { increment: status === "PENDING" ? 0 : 1 },
      nextAttemptAt:
        status === "FAILED"
          ? new Date(Date.now() + 15 * 60 * 1000)
          : status === "PENDING"
            ? new Date()
            : null,
    },
  });
}

export type InvoiceJobRunSummary = {
  claimed: number;
  done: number;
  failed: number;
};

/** Process pending outbox jobs for one invoice (or all due jobs if invoiceId omitted). */
export async function processInvoiceJobs(
  invoiceId?: string
): Promise<InvoiceJobRunSummary> {
  const now = new Date();
  const jobs = await prisma.invoiceJob.findMany({
    where: {
      status: { in: ["PENDING", "FAILED"] },
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
      ...(invoiceId ? { invoiceId } : {}),
      attempts: { lt: 12 },
    },
    orderBy: { createdAt: "asc" },
    take: invoiceId ? 10 : 40,
  });

  let done = 0;
  let failed = 0;

  for (const job of jobs) {
    try {
      if (job.type === "EMAIL") {
        await runEmailJob(job.invoiceId);
        await prisma.invoiceJob.update({
          where: { id: job.id },
          data: { status: "DONE", lastError: null, attempts: { increment: 1 } },
        });
        done += 1;
      } else if (job.type === "QBO_SYNC") {
        const result = await syncInvoiceToQuickBooks(job.invoiceId);
        await prisma.invoice.update({
          where: { id: job.invoiceId },
          data: {
            qbSyncStatus: result.status,
            qbDocId: result.docId || undefined,
          },
        });
        const ok = result.status !== "FAILED";
        await prisma.invoiceJob.update({
          where: { id: job.id },
          data: {
            status: ok ? "DONE" : "FAILED",
            lastError: result.error || null,
            attempts: { increment: 1 },
            nextAttemptAt: ok ? null : new Date(Date.now() + 15 * 60 * 1000),
          },
        });
        if (ok) done += 1;
        else failed += 1;
      } else if (job.type === "DROPBOX_SYNC") {
        const { buffer } = await ensurePdf(job.invoiceId);
        const result = await syncInvoiceToDropbox(job.invoiceId, buffer);
        await prisma.invoice.update({
          where: { id: job.invoiceId },
          data: {
            dropboxSyncStatus: result.status,
            dropboxPath: result.path || undefined,
          },
        });
        const ok = result.status !== "FAILED";
        await prisma.invoiceJob.update({
          where: { id: job.id },
          data: {
            status: ok ? "DONE" : "FAILED",
            lastError: result.error || null,
            attempts: { increment: 1 },
            nextAttemptAt: ok ? null : new Date(Date.now() + 15 * 60 * 1000),
          },
        });
        if (ok) done += 1;
        else failed += 1;
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[invoice-engine] job failed", job.type, job.id, msg);
      const heldUntilPay = /held until payment/i.test(msg);
      // Don't flip SKIPPED → FAILED when email is intentionally held for collect.
      if (heldUntilPay && job.type === "EMAIL") {
        await markJob(job.id, "FAILED", msg.slice(0, 500));
        await prisma.invoice.update({
          where: { id: job.invoiceId },
          data: { emailStatus: "SKIPPED" },
        });
        failed += 1;
        continue;
      }
      await markJob(job.id, "FAILED", msg.slice(0, 500));
      failed += 1;
      if (job.type === "EMAIL") {
        await prisma.invoice.update({
          where: { id: job.invoiceId },
          data: { emailStatus: "FAILED" },
        });
      } else if (job.type === "QBO_SYNC") {
        await prisma.invoice.update({
          where: { id: job.invoiceId },
          data: { qbSyncStatus: "FAILED" },
        });
      } else if (job.type === "DROPBOX_SYNC") {
        await prisma.invoice.update({
          where: { id: job.invoiceId },
          data: { dropboxSyncStatus: "FAILED" },
        });
      }
    }
  }

  return { claimed: jobs.length, done, failed };
}

export async function retryInvoiceJob(opts: {
  invoiceId: string;
  type: InvoiceJobType;
  actor: string;
  adminId?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const uniqueKey = `${opts.invoiceId}:${opts.type}`;
  await prisma.invoiceJob.upsert({
    where: { uniqueKey },
    create: {
      invoiceId: opts.invoiceId,
      type: opts.type,
      status: "PENDING",
      uniqueKey,
      nextAttemptAt: new Date(),
    },
    update: {
      status: "PENDING",
      nextAttemptAt: new Date(),
      lastError: null,
    },
  });
  await writeBillingAudit({
    actor: opts.actor,
    adminId: opts.adminId,
    action: "SYNC_RETRY",
    invoiceId: opts.invoiceId,
    meta: { type: opts.type },
  });
  await processInvoiceJobs(opts.invoiceId);
  return { ok: true };
}

function makeManualBookingId(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const suffix = Math.floor(Math.random() * 1000)
    .toString()
    .padStart(3, "0");
  return `MAN-${stamp}${suffix}`;
}

type StandaloneIssueInput = Omit<StandaloneInvoiceInput, "bookingId"> & {
  bookingId?: string;
  /** When set, upgrade this DRAFT to ISSUED instead of creating a new row. */
  draftId?: string;
};

async function resolveStandaloneLinks(input: {
  bookingId?: string;
  reservationId?: string | null;
}) {
  const bookingId = String(input.bookingId || "").trim() || makeManualBookingId();
  let reservationId = String(input.reservationId || "").trim() || null;
  if (reservationId) {
    const linked = await prisma.reservation.findUnique({
      where: { id: reservationId },
      select: { id: true },
    });
    if (!linked) reservationId = null;
  } else if (bookingId && !bookingId.startsWith("MAN-")) {
    const linked = await prisma.reservation.findUnique({
      where: { bookingId },
      select: { id: true },
    });
    if (linked) reservationId = linked.id;
  }
  return { bookingId, reservationId };
}

function validateStandaloneInput(
  input: StandaloneIssueInput,
  opts?: { allowEmptyEmail?: boolean }
) {
  const customerName = String(input.customerName || "").trim();
  const emailList = parseEmailList(input.customerEmail);
  if (!customerName) return { ok: false as const, error: "Customer name is required" };
  if (!opts?.allowEmptyEmail && !emailList.length) {
    return {
      ok: false as const,
      error: "At least one valid customer email is required",
    };
  }
  const customerEmail = emailList.length
    ? emailList.join(", ")
    : String(input.customerEmail || "").trim().toLowerCase();
  const rawLines = Array.isArray(input.lines) ? input.lines : [];
  if (!rawLines.length) {
    return { ok: false as const, error: "Add at least one line item" };
  }
  if (rawLines.length > 20) {
    return { ok: false as const, error: "Maximum 20 line items" };
  }
  return { ok: true as const, customerName, customerEmail, rawLines };
}

/** Save / update manual invoice as DRAFT — no email, no Stripe collect. */
export async function saveStandaloneDraft(
  input: StandaloneIssueInput,
  opts: { actor: string; adminId?: string | null }
) {
  const validated = validateStandaloneInput(input, { allowEmptyEmail: true });
  if (!validated.ok) return validated;
  const { customerName, customerEmail, rawLines } = validated;

  // Draft still needs a reachable email before issue; allow empty only if placeholder.
  const emailForSnap =
    customerEmail && customerEmail.includes("@")
      ? customerEmail
      : "draft@placeholder.local";

  const draftId = String(input.draftId || "").trim() || null;
  let existingDraft: {
    id: string;
    invoiceNumber: string;
    status: string;
  } | null = null;
  if (draftId) {
    existingDraft = await prisma.invoice.findUnique({
      where: { id: draftId },
      select: { id: true, invoiceNumber: true, status: true },
    });
    if (!existingDraft || existingDraft.status !== "DRAFT") {
      return { ok: false as const, error: "Draft not found (or already issued)" };
    }
  }

  const { bookingId, reservationId } = await resolveStandaloneLinks(input);
  const snapshot = buildStandaloneSnapshot({
    ...input,
    bookingId,
    reservationId,
    customerName,
    customerEmail: emailForSnap,
    companyName: await bookingCompanyName(reservationId),
  });
  if (!snapshot.lines.some((l) => l.key.startsWith("line_"))) {
    return { ok: false as const, error: "Line amounts must be non-zero" };
  }

  const money = {
    snapshotJson: JSON.stringify(snapshot),
    subtotal: snapshot.subtotal,
    discountAmount: snapshot.discountAmount,
    hst: snapshot.hst,
    gratuity: snapshot.gratuity,
    total: snapshot.total,
    customerName: snapshot.customer.name,
    customerEmail:
      emailForSnap === "draft@placeholder.local" ? "" : snapshot.customer.email,
    customerPhone: snapshot.customer.phone || null,
    reservationId,
    bookingId,
    source: reservationId ? "RESERVATION" : "MANUAL",
  };

  let row: { id: string; invoiceNumber: string; bookingId: string; total: number };
  if (existingDraft) {
    row = await prisma.invoice.update({
      where: { id: existingDraft.id },
      data: {
        ...money,
        status: "DRAFT",
        emailStatus: "SKIPPED",
        qbSyncStatus: "SKIPPED",
        dropboxSyncStatus: "SKIPPED",
      },
      select: {
        id: true,
        invoiceNumber: true,
        bookingId: true,
        total: true,
      },
    });
  } else {
    const invoiceNumber = await prisma.$transaction(async (tx) =>
      allocateInvoiceNumber(tx as any)
    );
    row = await prisma.invoice.create({
      data: {
        invoiceNumber,
        kind: "STANDARD",
        status: "DRAFT",
        revision: 0,
        createdByActor: opts.actor,
        emailStatus: "SKIPPED",
        qbSyncStatus: "SKIPPED",
        dropboxSyncStatus: "SKIPPED",
        ...money,
      },
      select: {
        id: true,
        invoiceNumber: true,
        bookingId: true,
        total: true,
      },
    });
  }

  await writeBillingAudit({
    actor: opts.actor,
    adminId: opts.adminId,
    action: existingDraft ? "MANUAL_INVOICE_DRAFT_UPDATED" : "MANUAL_INVOICE_DRAFT_SAVED",
    invoiceId: row.id,
    bookingId: row.bookingId,
    meta: { lineCount: rawLines.length, total: row.total },
  });

  return {
    ok: true as const,
    invoiceId: row.id,
    invoiceNumber: row.invoiceNumber,
    bookingId: row.bookingId,
    total: row.total,
    isDraft: true as const,
  };
}

/** Duplicate any STANDARD invoice into a new DRAFT (new number, new MAN- booking id). */
export async function duplicateInvoiceAsDraft(
  invoiceId: string,
  opts: { actor: string; adminId?: string | null }
) {
  const id = String(invoiceId || "").trim();
  if (!id) return { ok: false as const, error: "invoiceId required" };
  const src = await prisma.invoice.findUnique({ where: { id } });
  if (!src) return { ok: false as const, error: "Invoice not found" };
  if (src.kind !== "STANDARD") {
    return { ok: false as const, error: "Only STANDARD invoices can be duplicated" };
  }

  let snapshot: InvoiceFareSnapshot | null = null;
  try {
    snapshot = JSON.parse(src.snapshotJson) as InvoiceFareSnapshot;
  } catch {
    return { ok: false as const, error: "Invalid invoice snapshot" };
  }
  if (!snapshot) return { ok: false as const, error: "Invalid invoice snapshot" };

  const bookingId = makeManualBookingId();
  const nextSnap: InvoiceFareSnapshot = {
    ...snapshot,
    bookingId,
    reservationId: null,
    issuedAt: new Date().toISOString(),
    paymentStatus: "MANUAL",
    stripePaymentIntentId: null,
    cardLast4: null,
    cardType: null,
  };

  const invoiceNumber = await prisma.$transaction(async (tx) =>
    allocateInvoiceNumber(tx as any)
  );

  const row = await prisma.invoice.create({
    data: {
      invoiceNumber,
      kind: "STANDARD",
      status: "DRAFT",
      reservationId: null,
      bookingId,
      source: "MANUAL",
      revision: 0,
      snapshotJson: JSON.stringify(nextSnap),
      subtotal: src.subtotal,
      discountAmount: src.discountAmount,
      hst: src.hst,
      gratuity: src.gratuity,
      total: src.total,
      customerName: src.customerName,
      customerEmail: src.customerEmail,
      customerPhone: src.customerPhone,
      createdByActor: opts.actor,
      emailStatus: "SKIPPED",
      qbSyncStatus: "SKIPPED",
      dropboxSyncStatus: "SKIPPED",
    },
  });

  await writeBillingAudit({
    actor: opts.actor,
    adminId: opts.adminId,
    action: "MANUAL_INVOICE_DUPLICATED",
    invoiceId: row.id,
    bookingId,
    meta: {
      fromInvoiceId: src.id,
      fromInvoiceNumber: src.invoiceNumber,
    },
  });

  return {
    ok: true as const,
    invoiceId: row.id,
    invoiceNumber: row.invoiceNumber,
    bookingId: row.bookingId,
    total: row.total,
    fromInvoiceNumber: src.invoiceNumber,
    isDraft: true as const,
  };
}

/** Walk-in / phone billing — no Reservation row required. */
export async function issueStandaloneInvoice(
  input: StandaloneIssueInput,
  opts: { actor: string; adminId?: string | null }
) {
  const validated = validateStandaloneInput(input);
  if (!validated.ok) return validated;
  const { customerName, customerEmail, rawLines } = validated;

  const draftId = String(input.draftId || "").trim() || null;
  let draftRow: { id: string; invoiceNumber: string; status: string } | null =
    null;
  if (draftId) {
    draftRow = await prisma.invoice.findUnique({
      where: { id: draftId },
      select: { id: true, invoiceNumber: true, status: true },
    });
    if (!draftRow || draftRow.status !== "DRAFT") {
      return {
        ok: false as const,
        error: "Draft not found (or already issued) — clear form and try again",
      };
    }
  }

  const { bookingId, reservationId } = await resolveStandaloneLinks(input);

  // Avoid duplicate open issued invoices for the same booking (ignore drafts + self).
  if (bookingId) {
    const existingOpen = await prisma.invoice.findFirst({
      where: {
        bookingId,
        kind: "STANDARD",
        revision: 0,
        status: { not: "DRAFT" },
        ...(draftRow ? { id: { not: draftRow.id } } : {}),
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, invoiceNumber: true, snapshotJson: true },
    });
    if (existingOpen) {
      let paid = false;
      try {
        const snap = JSON.parse(existingOpen.snapshotJson) as {
          paymentStatus?: string;
        };
        paid = String(snap.paymentStatus || "").toUpperCase() === "PAID";
      } catch {
        /* ignore */
      }
      if (!paid) {
        return {
          ok: false as const,
          error: `Invoice ${existingOpen.invoiceNumber} already exists for ${bookingId} (unpaid). Collect payment on that invoice or delete it first.`,
        };
      }
    }
  }

  const snapshot = buildStandaloneSnapshot({
    ...input,
    bookingId,
    reservationId,
    customerName,
    customerEmail,
    companyName: await bookingCompanyName(reservationId),
  });
  if (!snapshot.lines.some((l) => l.key.startsWith("line_"))) {
    return { ok: false as const, error: "Line amounts must be non-zero" };
  }

  const alreadyPaid = Boolean(input.alreadyPaid);
  const method = String(input.paymentMethodLabel || "").trim();
  // Credit card / Stripe collect: hold email + sync until payment succeeds.
  // Cash/e-Transfer with alreadyPaid still emails immediately.
  const deferDelivery = !alreadyPaid && /^credit\s*card$/i.test(method);

  const dataCore = {
    kind: "STANDARD" as const,
    status: "ISSUED" as const,
    reservationId,
    bookingId,
    source: reservationId ? "RESERVATION" : "MANUAL",
    revision: 0,
    snapshotJson: JSON.stringify(snapshot),
    subtotal: snapshot.subtotal,
    discountAmount: snapshot.discountAmount,
    hst: snapshot.hst,
    gratuity: snapshot.gratuity,
    total: snapshot.total,
    customerName: snapshot.customer.name,
    customerEmail: snapshot.customer.email,
    customerPhone: snapshot.customer.phone || null,
    createdByActor: opts.actor,
    emailStatus: deferDelivery ? "SKIPPED" : "PENDING",
    qbSyncStatus: deferDelivery ? "SKIPPED" : "PENDING",
    dropboxSyncStatus: deferDelivery ? "SKIPPED" : "PENDING",
    pdfUrl: null,
    pdfStorageKey: null,
    stripePaymentIntentId: null,
  };

  const row = draftRow
    ? await prisma.invoice.update({
        where: { id: draftRow.id },
        data: dataCore,
      })
    : await prisma.invoice.create({
        data: {
          ...dataCore,
          invoiceNumber: await prisma.$transaction(async (tx) =>
            allocateInvoiceNumber(tx as any)
          ),
        },
      });

  if (!deferDelivery) {
    await enqueueJobs(row.id, ["EMAIL", "QBO_SYNC", "DROPBOX_SYNC"]);
    void processInvoiceJobs(row.id).catch(() => {});
  }

  await writeBillingAudit({
    actor: opts.actor,
    adminId: opts.adminId,
    action: draftRow
      ? "MANUAL_DRAFT_ISSUED"
      : "MANUAL_STANDALONE_INVOICE_ISSUED",
    invoiceId: row.id,
    bookingId,
    meta: {
      source: reservationId ? "RESERVATION" : "MANUAL",
      reservationId,
      lineCount: rawLines.length,
      alreadyPaid,
      deferDelivery,
      gratuity: snapshot.gratuity,
      fromDraft: Boolean(draftRow),
    },
  });

  return {
    ok: true as const,
    invoiceId: row.id,
    invoiceNumber: row.invoiceNumber,
    bookingId,
    reservationId,
    total: snapshot.total,
    alreadyPaid,
    deferDelivery,
  };
}

/**
 * Issue / ensure STANDARD invoice for an existing reservation.
 * - Already PAID booking → invoice + email immediately.
 * - Unpaid / cash / pay-later → invoice created with email HELD until Stripe payment
 *   (same collect flow as Create manual invoice: payment link + enter card).
 */
export async function issueManualInvoiceForReservation(
  reservationIdOrBookingId: string,
  opts: { actor: string; adminId?: string | null }
) {
  const key = String(reservationIdOrBookingId || "").trim();
  if (!key) return { ok: false as const, error: "Reservation id or booking id required" };

  // Accept either Prisma cuid OR public bookingId (e.g. SARJ-…).
  const r =
    (await prisma.reservation.findUnique({ where: { id: key } })) ||
    (await prisma.reservation.findUnique({ where: { bookingId: key } }));
  if (!r) {
    return {
      ok: false as const,
      error: "Reservation not found — use booking id (SARJ-…) or reservation id",
    };
  }
  const reservationId = r.id;
  const bookingPaid = String(r.paymentStatus || "").toUpperCase() === "PAID";

  // Paid bookings: issue + deliver email now.
  if (bookingPaid) {
    const result = await ensureStandardInvoiceForReservation(reservationId, {
      actor: opts.actor,
    });
    if (!result) {
      return { ok: false as const, error: "Could not issue invoice for paid reservation" };
    }
    await writeBillingAudit({
      actor: opts.actor,
      adminId: opts.adminId,
      action: "MANUAL_INVOICE_ENSURE",
      invoiceId: result.invoiceId,
      bookingId: r.bookingId,
    });
    void processInvoiceJobs(result.invoiceId).catch(() => {});
    return {
      ok: true as const,
      invoiceId: result.invoiceId,
      invoiceNumber: result.invoiceNumber,
      bookingId: r.bookingId,
      total: r.total,
      deferDelivery: false as const,
    };
  }

  // Unpaid: never email until card/payment link succeeds.
  const existing = await prisma.invoice.findFirst({
    where: { reservationId, kind: "STANDARD", revision: 0 },
  });
  if (existing) {
    let snapPaid = false;
    try {
      const snap = JSON.parse(existing.snapshotJson) as { paymentStatus?: string };
      snapPaid = String(snap.paymentStatus || "").toUpperCase() === "PAID";
    } catch {
      /* ignore */
    }
    if (!snapPaid) {
      // Hold / re-hold email until Stripe pay — but don't wipe DONE (already emailed once).
      if (
        existing.emailStatus !== "SKIPPED" &&
        existing.emailStatus !== "DONE"
      ) {
        await prisma.invoice.update({
          where: { id: existing.id },
          data: {
            emailStatus: "SKIPPED",
            qbSyncStatus: "SKIPPED",
            dropboxSyncStatus: "SKIPPED",
          },
        });
      }
      return {
        ok: true as const,
        invoiceId: existing.id,
        invoiceNumber: existing.invoiceNumber,
        bookingId: r.bookingId,
        total: existing.total,
        deferDelivery: true as const,
      };
    }
    return {
      ok: true as const,
      invoiceId: existing.id,
      invoiceNumber: existing.invoiceNumber,
      bookingId: r.bookingId,
      total: existing.total,
      deferDelivery: false as const,
    };
  }

  const source = r as unknown as ReservationInvoiceSource;
  const snapshot = buildStandardFareSnapshot(
    { ...source, paymentStatus: "UNPAID" },
    { kind: "STANDARD", revision: 0 }
  );
  const invoiceNumber = await prisma.$transaction(async (tx) =>
    allocateInvoiceNumber(tx as any)
  );
  const row = await prisma.invoice.create({
    data: {
      invoiceNumber,
      kind: "STANDARD",
      status: "ISSUED",
      reservationId,
      bookingId: r.bookingId,
      source: "RESERVATION",
      revision: 0,
      snapshotJson: JSON.stringify(snapshot),
      subtotal: snapshot.subtotal,
      discountAmount: snapshot.discountAmount,
      hst: snapshot.hst,
      gratuity: snapshot.gratuity,
      total: snapshot.total,
      customerName: snapshot.customer.name,
      customerEmail: snapshot.customer.email,
      customerPhone: snapshot.customer.phone || null,
      createdByActor: opts.actor,
      emailStatus: "SKIPPED",
      qbSyncStatus: "SKIPPED",
      dropboxSyncStatus: "SKIPPED",
    },
  });
  await writeBillingAudit({
    actor: opts.actor,
    adminId: opts.adminId,
    action: "RESERVATION_INVOICE_HELD_FOR_PAYMENT",
    invoiceId: row.id,
    bookingId: r.bookingId,
    meta: { deferDelivery: true },
  });
  return {
    ok: true as const,
    invoiceId: row.id,
    invoiceNumber: row.invoiceNumber,
    bookingId: r.bookingId,
    total: row.total,
    deferDelivery: true as const,
  };
}
