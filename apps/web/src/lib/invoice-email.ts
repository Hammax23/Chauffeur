/**
 * Professional tax-invoice email (Square-style layout, SARJ branding + logo).
 * Table-based HTML for Gmail / Outlook / Apple Mail.
 */
import { escapeHtml } from "@/lib/email-delivery";
import { readableParcelRequirements } from "@/lib/parcel";
import type { InvoiceFareSnapshot } from "@/lib/invoice-types";
import {
  buildInvoiceDisplayLines,
  discountLabel,
  displayBrandName,
  formatInvoicePhone,
  formatIssueDateShort,
  gratFuelLabel,
  invoiceGuestDisplay,
  invoiceLogoUrl,
  displayServiceTypeLabel,
  isMeaningfulTripDetail,
  isSnapshotPaid,
  moneyCad,
  moneyCadSigned,
  siteBaseUrl,
} from "@/lib/invoice-format";

const GOLD = "#C9A063";
const SLATE = "#0A1120";
const TEXT = "#1a1a1a";
const MUTED = "#64748b";
const RULE = "#C9A063";
const BORDER = "#e5e7eb";
const FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

function e(s: string | number | null | undefined): string {
  if (s == null) return "";
  return escapeHtml(String(s));
}

function itemRowsHtml(snapshot: InvoiceFareSnapshot): string {
  return buildInvoiceDisplayLines(snapshot)
    .map((line) => {
      const absUnit = Math.abs(line.unitPrice);
      const amountCell = moneyCadSigned(line.amount);
      return `<tr>
        <td style="padding:14px 0;border-bottom:1px solid ${BORDER};color:${TEXT};font-size:13px;line-height:1.55;vertical-align:top;">${e(line.description)}</td>
        <td class="inv-qty" style="padding:14px 8px;border-bottom:1px solid ${BORDER};color:${TEXT};font-size:13px;text-align:center;vertical-align:top;white-space:nowrap;">${e(String(line.quantity))}</td>
        <td class="inv-price" style="padding:14px 8px;border-bottom:1px solid ${BORDER};color:${TEXT};font-size:13px;text-align:right;vertical-align:top;white-space:nowrap;">${e(moneyCad(absUnit))}</td>
        <td class="inv-amount" style="padding:14px 0 14px 8px;border-bottom:1px solid ${BORDER};color:${TEXT};font-size:13px;text-align:right;vertical-align:top;white-space:nowrap;font-weight:600;">${e(amountCell)}</td>
      </tr>`;
    })
    .join("");
}

export type InvoiceEmailInput = {
  invoiceNumber: string;
  bookingId: string;
  snapshot: InvoiceFareSnapshot;
  kind?: string;
  isCopy?: boolean;
  /** Adds the "View invoice online" button (email only). */
  viewUrl?: string;
  /** Adds the payment button to an unpaid invoice (email only). */
  payUrl?: string;
  /** Records that the email was opened (email only). */
  openPixelUrl?: string;
  /** Rendering the online page: no button, no "attached" wording. */
  isWebView?: boolean;
};

/**
 * Full HTML invoice email matching a professional sales-receipt layout,
 * with SARJ logo and gold brand accents.
 */
export function buildInvoiceEmailHtml(input: InvoiceEmailInput): string {
  const { invoiceNumber, bookingId, snapshot, isCopy } = input;
  const isCredit = snapshot.kind === "CREDIT_NOTE" || input.kind === "CREDIT_NOTE";
  const paid = !isCredit && isSnapshotPaid(snapshot);
  const company = snapshot.company;
  const phone = formatInvoicePhone(company.phone);
  const issued = formatIssueDateShort(snapshot.issuedAt);
  const hstLine = company.hstNumber ? `GST/HST: ${company.hstNumber}` : "";
  const displayName = displayBrandName(company.legalName);
  const title = isCredit ? `Credit note ${invoiceNumber}` : `Invoice ${invoiceNumber}`;
  const thanks = isCredit
    ? `${displayName} — credit note for your records.`
    : `${displayName}, appreciate your business! See you again!`;
  const totalLabel = isCredit ? "Credit total" : paid ? "Total paid" : "Total Due";
  const paymentHeadline = isCredit
    ? "Credited"
    : paid
      ? `Paid ${issued}`
      : `Due ${issued}`;
  const guest = invoiceGuestDisplay(snapshot);

  // Display order: Subtotal → Grat → Discount → HST → Total
  const totalsRows = [
    `<tr>
      <td style="padding:4px 0;color:${MUTED};font-size:13px;">Subtotal</td>
      <td style="padding:4px 0;text-align:right;color:${TEXT};font-size:13px;">${e(moneyCadSigned(snapshot.subtotal))}</td>
    </tr>`,
    snapshot.gratuity > 0
      ? `<tr>
      <td style="padding:4px 0;color:${MUTED};font-size:13px;">${e(gratFuelLabel(snapshot))}</td>
      <td style="padding:4px 0;text-align:right;color:${TEXT};font-size:13px;">${e(moneyCad(snapshot.gratuity))}</td>
    </tr>`
      : "",
    snapshot.discountAmount > 0
      ? `<tr>
      <td style="padding:4px 0;color:${MUTED};font-size:13px;">${e(discountLabel(snapshot))}</td>
      <td style="padding:4px 0;text-align:right;color:${TEXT};font-size:13px;">${e(moneyCadSigned(-Math.abs(snapshot.discountAmount)))}</td>
    </tr>`
      : "",
    snapshot.hst !== 0
      ? `<tr>
      <td style="padding:4px 0;color:${MUTED};font-size:13px;">HST</td>
      <td style="padding:4px 0;text-align:right;color:${TEXT};font-size:13px;">${e(moneyCadSigned(snapshot.hst))}</td>
    </tr>`
      : "",
    `<tr>
      <td colspan="2" style="padding:10px 0 0 0;"><div style="height:1px;background:${BORDER};"></div></td>
    </tr>
    <tr>
      <td style="padding:12px 0 0 0;color:${TEXT};font-size:18px;font-weight:700;">${e(totalLabel)}</td>
      <td style="padding:12px 0 0 0;text-align:right;color:${TEXT};font-size:22px;font-weight:800;">${e(moneyCadSigned(snapshot.total))}</td>
    </tr>`,
  ]
    .filter(Boolean)
    .join("");

  const bullets = isCredit
    ? ""
    : `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px 0;">
        <tr>
          <td style="padding:4px 0;color:${TEXT};font-size:14px;line-height:1.55;vertical-align:top;width:22px;">★</td>
          <td style="padding:4px 0;color:${TEXT};font-size:14px;line-height:1.55;">Your safety and privacy is our top priority!</td>
        </tr>
      </table>`;

  const copyNote = isCopy
    ? " This message is a requested copy of your document."
    : "";

  const trip = snapshot.trip;
  const tripRows: { label: string; value: string }[] = [];
  if (trip?.serviceType) {
    tripRows.push({
      label: "Service",
      value: displayServiceTypeLabel(trip.serviceType),
    });
  }
  // Pickup name/phone appear in Customer block (not duplicated here).
  if (isMeaningfulTripDetail(trip?.waitingTime)) {
    tripRows.push({
      label: "Waiting time",
      value: String(trip.waitingTime).trim(),
    });
  }
  if (trip?.vehicle) tripRows.push({ label: "Vehicle", value: trip.vehicle });
  if (trip?.serviceDate || trip?.serviceTime) {
    tripRows.push({
      label: "Date / time",
      value: [trip.serviceDate, trip.serviceTime].filter(Boolean).join(" · "),
    });
  }
  if (trip?.pickupLocation) {
    tripRows.push({ label: "Pickup", value: trip.pickupLocation });
  }
  if (trip?.dropoffLocation) {
    tripRows.push({ label: "Drop-off", value: trip.dropoffLocation });
  }
  if (trip?.stops?.length) {
    tripRows.push({ label: "Stops", value: trip.stops.join(" → ") });
  }
  if (trip?.passengers && trip.passengers > 0) {
    tripRows.push({ label: "Passengers", value: String(trip.passengers) });
  }
  if (trip?.distance) tripRows.push({ label: "Distance", value: trip.distance });
  if (trip?.duration) tripRows.push({ label: "Duration", value: trip.duration });
  if (isMeaningfulTripDetail(trip?.etr407)) {
    tripRows.push({ label: "407 ETR", value: String(trip.etr407).trim() });
  }
  {
    const flight = [trip?.airline, trip?.flightNumber]
      .map((v) => String(v || "").trim())
      .filter((v) => isMeaningfulTripDetail(v))
      .join(" · ");
    if (flight) tripRows.push({ label: "Flight number", value: flight });
  }
  if (isMeaningfulTripDetail(trip?.specialRequirements)) {
    tripRows.push({
      label: "Special Details",
      value: readableParcelRequirements(String(trip.specialRequirements).trim()),
    });
  }

  const tripBlock =
    tripRows.length > 0
      ? `<tr>
          <td class="inv-pad" style="padding:0 32px;">
            <div style="height:1px;background:${BORDER};line-height:1px;font-size:0;">&nbsp;</div>
          </td>
        </tr>
        <tr>
          <td class="inv-pad" style="padding:18px 32px 8px 32px;">
            <p style="margin:0 0 10px 0;color:${MUTED};font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">Trip / service</p>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              ${tripRows
                .map(
                  (row) => `<tr>
                <td style="padding:5px 12px 5px 0;color:${MUTED};font-size:12px;vertical-align:top;width:120px;white-space:nowrap;">${e(row.label)}</td>
                <td style="padding:5px 0;color:${TEXT};font-size:13px;line-height:1.45;vertical-align:top;">${e(row.value).replace(/\n/g, "<br>")}</td>
              </tr>`
                )
                .join("")}
            </table>
          </td>
        </tr>`
      : "";

  const finePrint = isCredit
    ? `<p style="margin:0 0 20px 0;color:${MUTED};font-size:11px;line-height:1.55;">This credit note adjusts a previously issued SARJ tax invoice. Booking <strong style="color:#475569;">${e(bookingId)}</strong>.${input.isWebView ? "" : " The PDF attached is your official record."}${copyNote}</p>`
    : `<p style="margin:0 0 8px 0;color:${MUTED};font-size:11px;line-height:1.55;">
        Enjoy complimentary bottled water, gum and phone chargers, onboard Wi-Fi to check emails or browse internet on the way. Ask your chauffeur for details.
      </p>
      <p style="margin:0 0 20px 0;color:${MUTED};font-size:11px;line-height:1.55;">
        <strong style="color:#475569;">Terms:</strong> SARJ Worldwide is not liable for delays due to weather, road conditions, or events beyond our control.
        <strong style="color:#475569;">Cancellation:</strong> Transfers typically require 24 hours’ notice; coaches/buses 48 hours; hourly service often 12 hours — see your confirmation and
        <a href="${e(siteBaseUrl())}/privacy-policy#cancellation" style="color:${GOLD};text-decoration:underline;">cancellation policy</a> for full details.
        Booking <strong style="color:#475569;">${e(bookingId)}</strong>.${copyNote}
        ${input.isWebView ? "" : "A branded PDF tax invoice is attached (Stripe card receipts are payment confirmation only — not a duplicate charge)."}
      </p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>${e(title)} — SARJ Worldwide</title>
  <style>
    /* Phones: give the item description the room. Larger screens are unaffected. */
    @media only screen and (max-width:600px) {
      .inv-page { padding-left:4px !important; padding-right:4px !important; }
      .inv-pad { padding-left:14px !important; padding-right:14px !important; }
      .inv-qty { width:26px !important; padding-left:4px !important; padding-right:4px !important; }
      .inv-price, .inv-amount { width:1% !important; padding-left:4px !important; padding-right:0 !important; }
      .inv-price { padding-right:4px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:${FONT};-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="inv-page" style="background:#f3f4f6;padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="680" cellspacing="0" cellpadding="0" style="max-width:680px;width:100%;background:#ffffff;border:1px solid ${BORDER};">

        <tr>
          <td class="inv-pad" style="padding:28px 32px 18px 32px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr>
                <td style="vertical-align:top;width:62%;">
                  <table role="presentation" cellspacing="0" cellpadding="0">
                    <tr>
                      <td style="vertical-align:middle;padding-right:14px;">
                        <img src="${e(invoiceLogoUrl())}" width="140" alt="SARJ Worldwide" style="display:block;width:140px;height:auto;max-width:140px;border:0;" />
                      </td>
                      <td style="vertical-align:middle;">
                        <p style="margin:0;color:${SLATE};font-size:18px;font-weight:700;letter-spacing:-0.01em;line-height:1.2;">${e(displayName)}</p>
                        <p style="margin:4px 0 0 0;color:${MUTED};font-size:13px;line-height:1.4;">
                          <a href="tel:${e(company.phone.replace(/\s/g, ""))}" style="color:${MUTED};text-decoration:none;">${e(phone)}</a>
                        </p>
                        ${
                          hstLine
                            ? `<p style="margin:2px 0 0 0;color:${MUTED};font-size:12px;line-height:1.4;">${e(hstLine)}</p>`
                            : ""
                        }
                      </td>
                    </tr>
                  </table>
                </td>
                <td style="vertical-align:top;text-align:right;width:38%;">
                  <p style="margin:0;color:${TEXT};font-size:15px;font-weight:700;">${isCredit ? "Credit" : "Invoice"} #${e(invoiceNumber)}</p>
                  <p style="margin:6px 0 0 0;color:${MUTED};font-size:13px;">Issue date: ${e(issued)}</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td class="inv-pad" style="padding:0 32px;">
            <div style="height:3px;background:${RULE};line-height:3px;font-size:0;">&nbsp;</div>
          </td>
        </tr>

        <tr>
          <td class="inv-pad" style="padding:28px 32px 8px 32px;">
            <h1 style="margin:0 0 12px 0;color:${SLATE};font-size:28px;font-weight:700;letter-spacing:-0.02em;line-height:1.2;">${e(title)}</h1>
            <p style="margin:0 0 16px 0;color:${TEXT};font-size:15px;line-height:1.55;">${e(thanks)}</p>
            ${bullets}
            ${
              input.payUrl && !paid && !isCredit
                ? `<p style="margin:0 0 20px 0;"><a href="${e(input.payUrl)}" style="display:inline-block;background:${GOLD};color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:6px;">Pay securely</a></p>`
                : ""
            }
            ${
              input.viewUrl
                ? `<p style="margin:0 0 20px 0;"><a href="${e(input.viewUrl)}" style="display:inline-block;background:${GOLD};color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:6px;">View invoice online</a></p>`
                : ""
            }
            ${finePrint}
          </td>
        </tr>

        <tr>
          <td class="inv-pad" style="padding:0 32px;">
            <div style="height:1px;background:${BORDER};line-height:1px;font-size:0;">&nbsp;</div>
          </td>
        </tr>

        <tr>
          <td class="inv-pad" style="padding:22px 32px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr>
                <td style="vertical-align:top;width:33%;padding-right:12px;">
                  <p style="margin:0 0 6px 0;color:${MUTED};font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">Customer</p>
                  <p style="margin:0;color:${TEXT};font-size:14px;font-weight:600;line-height:1.4;">${e(guest.name)}</p>
                  ${
                    snapshot.customer.companyName
                      ? `<p style="margin:4px 0 0 0;color:${TEXT};font-size:13px;line-height:1.4;">${e(snapshot.customer.companyName)}</p>`
                      : ""
                  }
                  ${
                    guest.phone
                      ? `<p style="margin:4px 0 0 0;color:${MUTED};font-size:12px;line-height:1.4;">${e(formatInvoicePhone(guest.phone))}</p>`
                      : ""
                  }
                  <p style="margin:4px 0 0 0;color:${MUTED};font-size:12px;line-height:1.4;">
                    <a href="mailto:${e(snapshot.customer.email)}" style="color:${MUTED};text-decoration:none;">${e(snapshot.customer.email)}</a>
                  </p>
                </td>
                <td style="vertical-align:top;width:34%;padding:0 8px;">
                  <p style="margin:0 0 6px 0;color:${MUTED};font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">Invoice details</p>
                  <p style="margin:0;color:${TEXT};font-size:13px;line-height:1.45;">PDF created ${e(issued)}</p>
                  <p style="margin:4px 0 0 0;color:${TEXT};font-size:14px;font-weight:700;">${e(moneyCadSigned(snapshot.total))}</p>
                </td>
                <td style="vertical-align:top;width:33%;padding-left:12px;text-align:right;">
                  <p style="margin:0 0 6px 0;color:${MUTED};font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">Payment</p>
                  <p style="margin:0;color:${TEXT};font-size:13px;line-height:1.45;">${e(paymentHeadline)}</p>
                  <p style="margin:4px 0 0 0;color:${TEXT};font-size:14px;font-weight:700;">${e(moneyCadSigned(snapshot.total))}</p>
                  <p style="margin:4px 0 0 0;color:${MUTED};font-size:11px;">${e(snapshot.paymentMethodLabel || snapshot.paymentStatus || "")}</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        ${tripBlock}

        <tr>
          <td class="inv-pad" style="padding:0 32px;">
            <div style="height:1px;background:${BORDER};line-height:1px;font-size:0;">&nbsp;</div>
          </td>
        </tr>

        <tr>
          <td class="inv-pad" style="padding:8px 32px 8px 32px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr>
                <td style="padding:12px 0;border-bottom:2px solid ${SLATE};color:${MUTED};font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">Items</td>
                <td class="inv-qty" style="padding:12px 8px;border-bottom:2px solid ${SLATE};color:${MUTED};font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;text-align:center;width:70px;">Qty</td>
                <td class="inv-price" style="padding:12px 8px;border-bottom:2px solid ${SLATE};color:${MUTED};font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;text-align:right;width:80px;">Price</td>
                <td class="inv-amount" style="padding:12px 0 12px 8px;border-bottom:2px solid ${SLATE};color:${MUTED};font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;text-align:right;width:90px;">Amount</td>
              </tr>
              ${itemRowsHtml(snapshot)}
            </table>
          </td>
        </tr>

        <tr>
          <td class="inv-pad" style="padding:8px 32px 28px 32px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr>
                <td style="width:48%;">&nbsp;</td>
                <td style="width:52%;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                    ${totalsRows}
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td class="inv-pad" style="padding:18px 32px;background:#fafafa;border-top:1px solid ${BORDER};">
            <p style="margin:0;color:${MUTED};font-size:11px;line-height:1.55;text-align:center;">
              ${e(company.legalName)} · ${e(company.addressLine1)}${company.addressLine2 ? `, ${e(company.addressLine2)}` : ""}<br>
              <a href="mailto:${e(company.email)}" style="color:${GOLD};text-decoration:none;">${e(company.email)}</a>
              &nbsp;·&nbsp;
              <a href="${e(company.website)}" style="color:${GOLD};text-decoration:none;">${e(company.website.replace(/^https?:\/\//, ""))}</a>
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
${input.openPixelUrl ? `<img src="${e(input.openPixelUrl)}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px;" />` : ""}
</body>
</html>`;
}
