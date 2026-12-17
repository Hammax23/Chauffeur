/**
 * Professional SARJ trip invoice HTML (web print / Save as PDF).
 * Mirrors apps/mobile/utils/reservation-invoice.ts.
 */

export type InvoiceReservation = {
  bookingId: string;
  status: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  serviceDate: string;
  serviceTime: string;
  serviceType?: string | null;
  vehicle?: string | null;
  pickupLocation?: string | null;
  dropoffLocation?: string | null;
  stops?: string | null;
  rideFare?: number | string | null;
  subtotal?: number | string | null;
  hst?: number | string | null;
  gratuity?: number | string | null;
  total?: number | string | null;
  paymentStatus?: string | null;
  waitChargeAmount?: number | string | null;
};

function esc(s: string | null | undefined): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(n?: number | string | null): string {
  if (n == null || Number.isNaN(Number(n))) return "—";
  return `$${Number(n).toFixed(2)}`;
}

function formatDate(serviceDate: string, serviceTime: string): string {
  const time = (serviceTime || "").trim() || "—";
  const raw = (serviceDate || "").trim();
  if (!raw) return time;
  const parsed = new Date(raw.includes("T") ? raw : `${raw}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return `${raw} · ${time}`;
  const date = parsed.toLocaleDateString("en-CA", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  return `${date} · ${time}`;
}

function statusLabel(status: string): string {
  if (status === "DONE") return "Completed";
  if (status === "NO_SHOW") return "No-show";
  if (status === "CANCELLED" || status === "CANCELED") return "Cancelled";
  return status.replace(/_/g, " ");
}

export function paymentStatusLabel(status: string | null | undefined): string {
  const s = String(status || "").toUpperCase();
  if (s === "PAID") return "Paid";
  if (s === "CASH_ON_DELIVERY") return "Cash on delivery";
  if (s === "PENDING") return "Pending";
  if (s === "CANCELLED" || s === "CANCELED") return "Cancelled";
  if (s === "REFUNDED") return "Refunded";
  return s
    ? s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())
    : "—";
}

/** Professional SARJ invoice HTML for browser print → PDF. */
export function buildReservationInvoiceHtml(r: InvoiceReservation): string {
  const guest = `${r.firstName || ""} ${r.lastName || ""}`.trim() || "Guest";
  const issued = new Date().toLocaleDateString("en-CA", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const stops = String(r.stops || "")
    .split(/[|,]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const lines: { label: string; value: string; strong?: boolean }[] = [];
  if (r.rideFare != null && Number(r.rideFare) > 0) {
    lines.push({ label: "Ride fare", value: money(r.rideFare) });
  }
  if (r.subtotal != null && Number(r.subtotal) !== Number(r.rideFare || 0)) {
    lines.push({ label: "Subtotal", value: money(r.subtotal) });
  }
  if (r.gratuity != null && Number(r.gratuity) > 0) {
    lines.push({ label: "Admin, Fuel & Grat", value: money(r.gratuity) });
  }
  if (r.hst != null && Number(r.hst) > 0) lines.push({ label: "HST", value: money(r.hst) });
  if (r.waitChargeAmount != null && Number(r.waitChargeAmount) > 0) {
    lines.push({ label: "Pickup wait", value: money(r.waitChargeAmount) });
  }
  lines.push({ label: "Total (CAD)", value: money(r.total), strong: true });

  const fareRows = lines
    .map(
      (row) => `
      <tr>
        <td style="padding:10px 0;color:${row.strong ? "#1C1C1E" : "#6B6B70"};font-weight:${row.strong ? "700" : "500"};border-top:1px solid #E8E4DC;">${esc(row.label)}</td>
        <td style="padding:10px 0;text-align:right;color:${row.strong ? "#B8862E" : "#1C1C1E"};font-weight:${row.strong ? "800" : "600"};border-top:1px solid #E8E4DC;">${esc(row.value)}</td>
      </tr>`
    )
    .join("");

  const stopRows = stops.length
    ? `<div style="margin-top:10px;">
        <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;margin-bottom:4px;">Stops</div>
        <div style="font-size:13px;color:#1C1C1E;line-height:1.45;">${stops.map((s) => esc(s)).join("<br/>")}</div>
      </div>`
    : "";

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Invoice ${esc(r.bookingId)}</title>
</head>
<body style="margin:0;padding:0;background:#F7F4EF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1C1C1E;">
  <div style="max-width:680px;margin:0 auto;padding:36px 28px 48px;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:28px;">
      <div>
        <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#D4A04A;font-weight:800;margin-bottom:6px;">SARJ Worldwide</div>
        <div style="font-size:26px;font-weight:800;letter-spacing:-0.5px;color:#1C1C1E;">Invoice</div>
        <div style="margin-top:6px;font-size:13px;color:#6B6B70;">Luxury chauffeur services</div>
      </div>
      <div style="text-align:right;font-size:12px;color:#6B6B70;line-height:1.55;">
        <div>reserve@sarjworldwide.ca</div>
        <div>+1 416-893-5779</div>
        <div>sarjworldwide.ca</div>
      </div>
    </div>

    <div style="background:#fff;border:1px solid #E8E4DC;border-radius:16px;padding:22px 22px 8px;margin-bottom:16px;">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
        <div>
          <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;">Invoice #</div>
          <div style="font-size:16px;font-weight:800;color:#B8862E;margin-top:2px;">${esc(r.bookingId)}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;">Issued</div>
          <div style="font-size:14px;font-weight:600;margin-top:2px;">${esc(issued)}</div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-top:12px;border-top:1px solid #E8E4DC;margin-bottom:14px;">
        <div>
          <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;">Billed to</div>
          <div style="font-size:15px;font-weight:700;margin-top:2px;">${esc(guest)}</div>
          <div style="font-size:12px;color:#6B6B70;margin-top:2px;">${esc(r.email || "")}</div>
          ${r.phone ? `<div style="font-size:12px;color:#6B6B70;">${esc(r.phone)}</div>` : ""}
        </div>
        <div style="text-align:right;">
          <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;">Status</div>
          <div style="display:inline-block;margin-top:4px;padding:4px 10px;border-radius:999px;background:rgba(212,160,74,0.14);color:#7A5A28;font-size:12px;font-weight:700;">${esc(statusLabel(r.status))}</div>
        </div>
      </div>
    </div>

    <div style="background:#fff;border:1px solid #E8E4DC;border-radius:16px;padding:22px;margin-bottom:16px;">
      <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;margin-bottom:12px;">Trip details</div>
      <div style="margin-bottom:12px;">
        <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;">Service date</div>
        <div style="font-size:14px;font-weight:600;margin-top:2px;">${esc(formatDate(r.serviceDate, r.serviceTime))}</div>
      </div>
      <div style="margin-bottom:12px;">
        <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;">Vehicle</div>
        <div style="font-size:14px;font-weight:600;margin-top:2px;">${esc(r.vehicle || "—")}</div>
      </div>
      <div style="margin-bottom:12px;">
        <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;">Service</div>
        <div style="font-size:14px;font-weight:600;margin-top:2px;">${esc(r.serviceType || "Chauffeur")}</div>
      </div>
      <div style="margin-bottom:10px;">
        <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;">Pickup</div>
        <div style="font-size:14px;font-weight:600;margin-top:2px;line-height:1.4;">${esc(r.pickupLocation || "—")}</div>
      </div>
      <div>
        <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;">Drop-off</div>
        <div style="font-size:14px;font-weight:600;margin-top:2px;line-height:1.4;">${esc(r.dropoffLocation || "—")}</div>
      </div>
      ${stopRows}
    </div>

    <div style="background:#fff;border:1px solid #E8E4DC;border-radius:16px;padding:18px 22px;margin-bottom:20px;">
      <div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#8E8E93;font-weight:700;margin-bottom:4px;">Fare summary</div>
      <table style="width:100%;border-collapse:collapse;">${fareRows}</table>
      <div style="margin-top:4px;font-size:11px;color:#8E8E93;">Payment: ${esc(paymentStatusLabel(r.paymentStatus))}</div>
    </div>

    <div style="text-align:center;font-size:11px;color:#8E8E93;line-height:1.55;">
      Thank you for riding with SARJ Worldwide.<br/>
      Questions about this invoice? Email reserve@sarjworldwide.ca or call +1 416-893-5779.
    </div>
  </div>
  <script>window.onload=function(){setTimeout(function(){window.print();},250);};</script>
</body>
</html>`;
}

export function invoiceFileName(bookingId: string): string {
  const safe = (bookingId || "reservation").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `SARJ_Invoice_${safe}.pdf`;
}

/** Opens a print-ready invoice window (user can Save as PDF). */
export function printReservationInvoice(r: InvoiceReservation): void {
  const html = buildReservationInvoiceHtml(r);
  const w = window.open("", "_blank", "noopener,noreferrer,width=800,height=900");
  if (!w) {
    throw new Error("Please allow pop-ups to print or save your invoice.");
  }
  try {
    w.document.title = invoiceFileName(r.bookingId).replace(/\.pdf$/i, "");
  } catch {
    /* ignore */
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
}
