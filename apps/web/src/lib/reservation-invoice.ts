/**
 * Professional SARJ trip invoice HTML (web print / Save as PDF).
 * Compact single-page layout with company logo (`/logo1.png`).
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

export function invoiceFileName(bookingId: string): string {
  const safe = (bookingId || "reservation").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `SARJ_Invoice_${safe}.pdf`;
}

type BuildOpts = {
  /** Absolute or data URL for logo — required for iframe print (about:blank has no base). */
  logoUrl?: string | null;
  /** Document base href so relative assets resolve (e.g. https://site/). */
  baseHref?: string | null;
};

/** Compact single-page SARJ invoice HTML. */
export function buildReservationInvoiceHtml(
  r: InvoiceReservation,
  opts: BuildOpts = {}
): string {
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
        <td class="${row.strong ? "strong" : ""}">${esc(row.label)}</td>
        <td class="num ${row.strong ? "strong gold" : ""}">${esc(row.value)}</td>
      </tr>`
    )
    .join("");

  const stopRows = stops.length
    ? `<div class="field"><span class="lbl">Stops</span><span class="val">${stops
        .map((s) => esc(s))
        .join(" · ")}</span></div>`
    : "";

  const title = invoiceFileName(r.bookingId).replace(/\.pdf$/i, "");
  const logoSrc = opts.logoUrl?.trim() || "";
  const base = opts.baseHref?.trim()
    ? `<base href="${esc(opts.baseHref)}" />`
    : "";

  const logoBlock = logoSrc
    ? `<img class="logo" src="${esc(logoSrc)}" alt="SARJ Worldwide" width="140" height="55" />`
    : `<div class="logo-fallback">SARJ Worldwide</div>`;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  ${base}
  <title>${esc(title)}</title>
  <style>
    @page { size: letter; margin: 10mm 12mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #1C1C1E;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 11px;
      line-height: 1.35;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet { max-width: 680px; margin: 0 auto; padding: 0; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: 10px;
      padding-bottom: 8px;
      border-bottom: 1.5px solid #E8E4DC;
    }
    .logo { display: block; height: 42px; width: auto; max-width: 150px; object-fit: contain; }
    .logo-fallback {
      font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase;
      color: #D4A04A; font-weight: 800;
    }
    .brand-sub { margin-top: 2px; font-size: 10px; color: #6B6B70; }
    .title { margin: 2px 0 0; font-size: 18px; font-weight: 800; letter-spacing: -0.3px; }
    .contact { text-align: right; font-size: 10px; color: #6B6B70; line-height: 1.45; }
    .card {
      border: 1px solid #E8E4DC;
      border-radius: 8px;
      padding: 8px 10px;
      margin-bottom: 8px;
      background: #fff;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .lbl {
      display: block;
      font-size: 8px;
      letter-spacing: 0.8px;
      text-transform: uppercase;
      color: #8E8E93;
      font-weight: 700;
      margin-bottom: 1px;
    }
    .val { font-size: 11px; font-weight: 600; line-height: 1.3; }
    .gold { color: #B8862E !important; }
    .badge {
      display: inline-block;
      margin-top: 2px;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(212,160,74,0.14);
      color: #7A5A28;
      font-size: 10px;
      font-weight: 700;
    }
    .grid2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 12px;
    }
    .field { margin: 0; }
    .span2 { grid-column: 1 / -1; }
    table.fare { width: 100%; border-collapse: collapse; }
    table.fare td {
      padding: 3px 0;
      border-top: 1px solid #EDE8DD;
      font-size: 11px;
      color: #6B6B70;
      font-weight: 500;
    }
    table.fare td.num { text-align: right; color: #1C1C1E; font-weight: 600; }
    table.fare td.strong { color: #1C1C1E; font-weight: 800; }
    .pay { margin-top: 2px; font-size: 9px; color: #8E8E93; }
    .foot {
      text-align: center;
      font-size: 9px;
      color: #8E8E93;
      line-height: 1.4;
      margin-top: 6px;
    }
    @media print {
      body { background: #fff !important; }
      .sheet { max-width: none; }
      .card { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        ${logoBlock}
        <div class="title">Invoice</div>
        <div class="brand-sub">Luxury chauffeur services</div>
      </div>
      <div class="contact">
        <div>reserve@sarjworldwide.ca</div>
        <div>+1 416-893-5779</div>
        <div>sarjworldwide.ca</div>
      </div>
    </div>

    <div class="card">
      <div class="row" style="margin-bottom:6px;">
        <div>
          <span class="lbl">Invoice #</span>
          <span class="val gold">${esc(r.bookingId)}</span>
        </div>
        <div style="text-align:right;">
          <span class="lbl">Issued</span>
          <span class="val">${esc(issued)}</span>
        </div>
      </div>
      <div class="row" style="padding-top:6px;border-top:1px solid #EDE8DD;">
        <div>
          <span class="lbl">Billed to</span>
          <span class="val">${esc(guest)}</span>
          <div style="font-size:10px;color:#6B6B70;font-weight:500;margin-top:1px;">${esc(r.email || "")}</div>
          ${r.phone ? `<div style="font-size:10px;color:#6B6B70;font-weight:500;">${esc(r.phone)}</div>` : ""}
        </div>
        <div style="text-align:right;">
          <span class="lbl">Status</span>
          <span class="badge">${esc(statusLabel(r.status))}</span>
        </div>
      </div>
    </div>

    <div class="card">
      <span class="lbl" style="margin-bottom:6px;">Trip details</span>
      <div class="grid2">
        <div class="field"><span class="lbl">Service date</span><span class="val">${esc(formatDate(r.serviceDate, r.serviceTime))}</span></div>
        <div class="field"><span class="lbl">Vehicle</span><span class="val">${esc(r.vehicle || "—")}</span></div>
        <div class="field span2"><span class="lbl">Service</span><span class="val">${esc(r.serviceType || "Chauffeur")}</span></div>
        <div class="field span2"><span class="lbl">Pickup</span><span class="val">${esc(r.pickupLocation || "—")}</span></div>
        <div class="field span2"><span class="lbl">Drop-off</span><span class="val">${esc(r.dropoffLocation || "—")}</span></div>
        ${stopRows ? `<div class="field span2">${stopRows}</div>` : ""}
      </div>
    </div>

    <div class="card">
      <span class="lbl" style="margin-bottom:2px;">Fare summary</span>
      <table class="fare">${fareRows}</table>
      <div class="pay">Payment: ${esc(paymentStatusLabel(r.paymentStatus))}</div>
    </div>

    <div class="foot">
      Thank you for riding with SARJ Worldwide.<br/>
      Questions? Email reserve@sarjworldwide.ca or call +1 416-893-5779.
    </div>
  </div>
</body>
</html>`;
}

/** Load logo as data URL so print works even inside a blank iframe. */
async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch(`${window.location.origin}/logo1.png`, { cache: "force-cache" });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Print / Save as PDF via a hidden iframe (no popup blocker).
 * In the system dialog choose "Save as PDF" / "Microsoft Print to PDF".
 */
export async function printReservationInvoice(r: InvoiceReservation): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("Printing is only available in the browser.");
  }

  const logoUrl =
    (await loadLogoDataUrl()) || `${window.location.origin}/logo1.png`;
  const html = buildReservationInvoiceHtml(r, {
    logoUrl,
    baseHref: `${window.location.origin}/`,
  });

  const iframe = document.createElement("iframe");
  iframe.title = "SARJ invoice";
  iframe.setAttribute("aria-hidden", "true");
  Object.assign(iframe.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "0",
    height: "0",
    border: "0",
    opacity: "0",
    pointerEvents: "none",
  });
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = win?.document;
  if (!win || !doc) {
    iframe.remove();
    throw new Error("Unable to prepare the invoice for printing.");
  }

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    try {
      iframe.remove();
    } catch {
      /* already removed */
    }
  };

  const triggerPrint = () => {
    try {
      win.focus();
      win.print();
    } catch (err) {
      console.error("[printReservationInvoice]", err);
    } finally {
      window.setTimeout(cleanup, 1500);
    }
  };

  // Wait for logo image before printing so it appears on the PDF.
  const imgs = Array.from(doc.images || []);
  if (!imgs.length) {
    window.setTimeout(triggerPrint, 150);
    return;
  }
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          img.onload = () => resolve();
          img.onerror = () => resolve();
        })
    )
  );
  window.setTimeout(triggerPrint, 80);
}
