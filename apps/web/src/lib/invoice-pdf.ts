import "server-only";
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import type { InvoiceFareSnapshot } from "@/lib/invoice-types";
import { roundMoney } from "@/lib/invoice-types";
import {
  buildInvoiceDisplayLines,
  discountLabel,
  displayBrandName,
  formatInvoicePhone,
  formatIssueDateLong,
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
import { readableParcelRequirements } from "@/lib/parcel";

/** Five-pointed star as a shape: the PDF's built-in fonts have no ★ and print "&". */
function drawStar(doc: PDFKit.PDFDocument, cx: number, cy: number, r: number): void {
  const points: [number, number][] = Array.from({ length: 10 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 ? r * 0.42 : r;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  });
  doc.polygon(...points).fill("#1a1a1a");
}

async function loadLogoBuffer(): Promise<Buffer | null> {
  try {
    const local = path.join(process.cwd(), "public", "logo1.png");
    if (fs.existsSync(local)) return fs.readFileSync(local);
  } catch {
    /* fall through */
  }
  try {
    const res = await fetch(invoiceLogoUrl(), { cache: "force-cache" });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

function clipText(raw: string, max: number): string {
  const t = String(raw || "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Build a Canada-style tax invoice PDF from an immutable snapshot — single LETTER page. */
export async function buildInvoicePdfBuffer(opts: {
  invoiceNumber: string;
  snapshot: InvoiceFareSnapshot;
  docTitle?: string;
}): Promise<Buffer> {
  const { invoiceNumber, snapshot } = opts;
  const isCredit = snapshot.kind === "CREDIT_NOTE";
  const paid = !isCredit && isSnapshotPaid(snapshot);
  const title =
    opts.docTitle ||
    (isCredit
      ? "Credit Note"
      : snapshot.kind === "SUPPLEMENT"
        ? "Supplemental Invoice"
        : snapshot.kind === "REVISION"
          ? "Invoice Revision"
          : "Tax Invoice");

  const logo = await loadLogoBuffer();

  return new Promise((resolve, reject) => {
    // Compact margins so content stays on one LETTER page.
    const margin = 36;
    const doc = new PDFDocument({
      size: "LETTER",
      margin,
      autoFirstPage: true,
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(Buffer.from(c)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const c = snapshot.company;
    const gold = "#C9A063";
    const slate = "#0A1120";
    const muted = "#64748b";
    const brand = displayBrandName(c.legalName);
    const phone = formatInvoicePhone(c.phone);
    const issued = formatIssueDateLong(snapshot.issuedAt);
    const leftX = margin;
    const rightEdge = doc.page.width - margin;
    const pageWidth = rightEdge - leftX;
    const pageBottom = doc.page.height - margin;

    // —— Header ——
    const headerTop = margin;
    const logoW = 110;
    const logoH = Math.round(logoW * (322 / 823));
    if (logo) {
      try {
        doc.image(logo, leftX, headerTop, { width: logoW });
      } catch {
        /* ignore bad image */
      }
    }

    const textLeft = logo ? leftX + logoW + 10 : leftX;
    const metaTop = headerTop + 2;
    doc
      .fillColor(slate)
      .font("Helvetica-Bold")
      .fontSize(11)
      .text(brand, textLeft, metaTop, { width: 200 });
    doc
      .fillColor(muted)
      .font("Helvetica")
      .fontSize(8)
      .text(phone, textLeft, metaTop + 14, { width: 200 });
    if (c.hstNumber) {
      doc.text(`GST/HST: ${c.hstNumber}`, textLeft, metaTop + 25, { width: 200 });
    } else {
      doc
        .fillColor("#a00")
        .text("GST/HST: (set BILLING_HST_NUMBER)", textLeft, metaTop + 25, {
          width: 200,
        });
    }

    doc
      .fillColor(slate)
      .font("Helvetica-Bold")
      .fontSize(10)
      .text(`${isCredit ? "Credit" : "Invoice"} #${invoiceNumber}`, leftX, metaTop, {
        width: pageWidth,
        align: "right",
      });
    doc
      .fillColor(muted)
      .font("Helvetica")
      .fontSize(8)
      .text(`Issue date: ${issued}`, leftX, metaTop + 13, {
        width: pageWidth,
        align: "right",
      });

    const ruleY = headerTop + Math.max(logoH, 38) + 8;
    doc
      .moveTo(leftX, ruleY)
      .lineTo(rightEdge, ruleY)
      .lineWidth(2)
      .strokeColor(gold)
      .stroke();

    let y = ruleY + 10;
    doc
      .fillColor(slate)
      .font("Helvetica-Bold")
      .fontSize(16)
      .text(`${title} ${invoiceNumber}`, leftX, y, { width: pageWidth });
    y = doc.y + 4;

    doc
      .fillColor("#1a1a1a")
      .font("Helvetica")
      .fontSize(9)
      .text(
        isCredit
          ? `${brand} — credit note for your records.`
          : `${brand}, appreciate your business! See you again!`,
        leftX,
        y,
        { width: pageWidth }
      );
    y = doc.y + 5;

    if (!isCredit) {
      doc.font("Helvetica").fontSize(8).fillColor("#1a1a1a");
      drawStar(doc, leftX + 3.5, y + 3.6, 4);
      doc.fillColor("#1a1a1a").text("Your safety and privacy is our top priority!", leftX + 12, y, {
        width: pageWidth - 12,
      });
      y = doc.y + 3;
      doc
        .fillColor(muted)
        .fontSize(7)
        .text(
          "Enjoy complimentary bottled water, gum and phone chargers, onboard Wi-Fi to check emails or browse internet on the way. Ask your chauffeur for details.",
          leftX,
          y,
          { width: pageWidth }
        );
      y = doc.y + 2;
      doc.text(
        `Terms: SARJ Worldwide is not liable for delays due to weather, road conditions, or events beyond our control. Cancellation: see ${siteBaseUrl()}/privacy-policy#cancellation. Booking ${snapshot.bookingId}.`,
        leftX,
        y,
        { width: pageWidth }
      );
      y = doc.y + 6;
    } else {
      doc
        .fillColor(muted)
        .fontSize(7)
        .text(
          `This credit note adjusts a previously issued SARJ tax invoice. Booking ${snapshot.bookingId}.`,
          leftX,
          y,
          { width: pageWidth }
        );
      y = doc.y + 6;
    }

    doc
      .moveTo(leftX, y)
      .lineTo(rightEdge, y)
      .lineWidth(0.6)
      .strokeColor("#e5e7eb")
      .stroke();
    y += 8;

    // Customer | Invoice details | Payment
    const colW = pageWidth / 3;
    const paymentHeadline = isCredit
      ? "Credited"
      : paid
        ? `Paid ${issued}`
        : `Due ${issued}`;

    doc.fillColor(muted).font("Helvetica-Bold").fontSize(7);
    doc.text("CUSTOMER", leftX, y, { width: colW - 6 });
    doc.text("INVOICE DETAILS", leftX + colW, y, { width: colW - 6 });
    doc.text("PAYMENT", leftX + colW * 2, y, { width: colW, align: "right" });
    y += 9;

    const guest = invoiceGuestDisplay(snapshot);
    doc.fillColor(slate).font("Helvetica-Bold").fontSize(9);
    doc.text(clipText(guest.name, 42), leftX, y, { width: colW - 6 });
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor("#1a1a1a")
      .text(`PDF created ${issued}`, leftX + colW, y, { width: colW - 6 });
    doc.text(paymentHeadline, leftX + colW * 2, y, { width: colW, align: "right" });
    y += 10;

    doc.fillColor(muted).font("Helvetica").fontSize(7);
    doc.text(clipText(snapshot.customer.email || "", 48), leftX, y, {
      width: colW - 6,
    });
    doc
      .fillColor(slate)
      .font("Helvetica-Bold")
      .fontSize(9)
      .text(moneyCadSigned(snapshot.total), leftX + colW, y, { width: colW - 6 });
    doc.text(moneyCadSigned(snapshot.total), leftX + colW * 2, y, {
      width: colW,
      align: "right",
    });
    y += 9;
    if (guest.phone) {
      doc
        .fillColor(muted)
        .font("Helvetica")
        .fontSize(7)
        .text(formatInvoicePhone(guest.phone), leftX, y, { width: colW - 6 });
      y += 8;
    }
    if (snapshot.paymentMethodLabel || snapshot.paymentStatus) {
      doc
        .fillColor(muted)
        .font("Helvetica")
        .fontSize(7)
        .text(
          clipText(snapshot.paymentMethodLabel || snapshot.paymentStatus || "", 36),
          leftX + colW * 2,
          y - (guest.phone ? 8 : 0),
          { width: colW, align: "right" }
        );
      if (!guest.phone) y += 8;
    }

    if (snapshot.customer.companyName) {
      doc
        .fillColor(slate)
        .font("Helvetica")
        .fontSize(7)
        .text(clipText(snapshot.customer.companyName, 48), leftX, y, { width: colW - 6 });
      y += 8;
    }

    y += 4;

    // Trip / service — compact rows, never paginate
    const trip = snapshot.trip;
    const tripRows: { label: string; value: string }[] = [];
    if (trip?.serviceType) {
      tripRows.push({
        label: "Service",
        value: displayServiceTypeLabel(trip.serviceType),
      });
    }
    if (isMeaningfulTripDetail(trip?.waitingTime)) {
      tripRows.push({
        label: "Waiting",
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
    if (trip?.childSeats && trip.childSeats > 0) {
      tripRows.push({
        label: "Child seats",
        value: [String(trip.childSeats), trip.childSeatType]
          .filter(Boolean)
          .join(" · "),
      });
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
      if (flight) tripRows.push({ label: "Flight", value: flight });
    }
    if (isMeaningfulTripDetail(trip?.flightNote)) {
      tripRows.push({ label: "Flight note", value: String(trip.flightNote).trim() });
    }
    if (isMeaningfulTripDetail(trip?.specialRequirements)) {
      // One row per line, so parcel details and typed requests are not run together.
      readableParcelRequirements(String(trip.specialRequirements).trim())
        .split("\n")
        .filter((line) => line.trim())
        .slice(0, 8)
        .forEach((line, i) => tripRows.push({ label: i === 0 ? "Special" : "", value: line.trim() }));
    }

    if (tripRows.length > 0) {
      doc
        .moveTo(leftX, y)
        .lineTo(rightEdge, y)
        .lineWidth(0.6)
        .strokeColor("#e5e7eb")
        .stroke();
      y += 6;
      doc.fillColor(muted).font("Helvetica-Bold").fontSize(7).text("TRIP / SERVICE", leftX, y);
      y += 9;
      doc.font("Helvetica").fontSize(8);
      for (const row of tripRows) {
        const rowTop = y;
        const value = clipText(row.value, 95);
        doc.fillColor(muted).text(row.label ? `${row.label}:` : "", leftX, rowTop, {
          width: 72,
          lineBreak: false,
        });
        doc.fillColor(slate).text(value, leftX + 74, rowTop, {
          width: pageWidth - 74,
          lineBreak: false,
        });
        y = rowTop + 11;
      }
      y += 2;
    }

    doc
      .moveTo(leftX, y)
      .lineTo(rightEdge, y)
      .lineWidth(0.6)
      .strokeColor("#e5e7eb")
      .stroke();
    y += 6;

    // Items table
    const qtyX = 390;
    const priceX = 430;
    const amtX = 500;
    doc
      .moveTo(leftX, y + 11)
      .lineTo(rightEdge, y + 11)
      .lineWidth(1)
      .strokeColor(slate)
      .stroke();

    doc.fillColor(muted).font("Helvetica-Bold").fontSize(7);
    doc.text("ITEMS", leftX, y);
    doc.text("QTY", qtyX, y, { width: 36, align: "center" });
    doc.text("PRICE", priceX, y, { width: 56, align: "right" });
    doc.text("AMOUNT", amtX, y, { width: 58, align: "right" });
    y += 14;

    const displayLines = buildInvoiceDisplayLines(snapshot);
    const itemBudget = Math.max(3, displayLines.length);
    // Keep room for totals (~90) + footer (~40)
    const maxItemBottom = pageBottom - 130;
    const perItem = Math.min(
      16,
      Math.max(11, Math.floor((maxItemBottom - y) / Math.max(itemBudget, 1)))
    );

    doc.font("Helvetica").fontSize(8).fillColor("#1a1a1a");
    for (const line of displayLines) {
      if (y > maxItemBottom) break;
      const desc = clipText(line.description, 78);
      doc.text(desc, leftX, y, { width: 330, lineBreak: false });
      doc.text(String(line.quantity), qtyX, y, { width: 36, align: "center" });
      doc.text(moneyCad(Math.abs(line.unitPrice)), priceX, y, {
        width: 56,
        align: "right",
      });
      doc.font("Helvetica-Bold").text(moneyCadSigned(line.amount), amtX, y, {
        width: 58,
        align: "right",
      });
      doc.font("Helvetica");
      y += perItem;
      doc
        .moveTo(leftX, y - 3)
        .lineTo(rightEdge, y - 3)
        .lineWidth(0.4)
        .strokeColor("#e5e7eb")
        .stroke();
    }

    // Totals
    y += 4;
    const totalsX = 350;
    const totalsLabelW = 120;
    const totalsValX = 480;

    const addTotalRow = (label: string, value: string, bold = false) => {
      doc
        .font(bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(bold ? 11 : 8)
        .fillColor(bold ? slate : muted)
        .text(label, totalsX, y, { width: totalsLabelW, lineBreak: false });
      doc
        .fillColor(slate)
        .font(bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(bold ? 12 : 8)
        .text(value, totalsValX, y, { width: 78, align: "right", lineBreak: false });
      y += bold ? 15 : 11;
    };

    addTotalRow("Subtotal", moneyCadSigned(snapshot.subtotal));
    if (snapshot.gratuity > 0) {
      addTotalRow(gratFuelLabel(snapshot), moneyCad(snapshot.gratuity));
    }
    if (snapshot.discountAmount > 0) {
      addTotalRow(
        discountLabel(snapshot),
        moneyCadSigned(-Math.abs(snapshot.discountAmount))
      );
    }
    if (roundMoney(snapshot.hst) !== 0) {
      addTotalRow("HST", moneyCadSigned(snapshot.hst));
    }

    doc
      .moveTo(totalsX, y)
      .lineTo(rightEdge, y)
      .lineWidth(0.6)
      .strokeColor("#e5e7eb")
      .stroke();
    y += 5;

    const totalLabel = isCredit ? "Credit total" : paid ? "Total paid" : "Total Due";
    addTotalRow(totalLabel, moneyCadSigned(snapshot.total), true);

    if (isCredit && snapshot.creditOfInvoiceNumber) {
      y += 2;
      doc
        .font("Helvetica")
        .fontSize(7)
        .fillColor(muted)
        .text(`Credit against invoice ${snapshot.creditOfInvoiceNumber}`, leftX, y, {
          lineBreak: false,
        });
      y += 10;
    }

    // Footer — pin near bottom of page 1 without creating page 2
    y = Math.min(Math.max(y + 10, pageBottom - 36), pageBottom - 28);
    doc
      .moveTo(leftX, y)
      .lineTo(rightEdge, y)
      .lineWidth(0.6)
      .strokeColor("#e5e7eb")
      .stroke();
    y += 6;
    doc
      .font("Helvetica")
      .fontSize(7)
      .fillColor(muted)
      .text(
        `${c.legalName} · ${c.addressLine1}${c.addressLine2 ? `, ${c.addressLine2}` : ""}`,
        leftX,
        y,
        { width: pageWidth, align: "center", lineBreak: false }
      );
    y += 9;
    doc.text(`${c.email} · ${c.website.replace(/^https?:\/\//, "")}`, leftX, y, {
      width: pageWidth,
      align: "center",
      lineBreak: false,
    });

    doc.end();
  });
}

export function invoicePdfFileName(invoiceNumber: string): string {
  const safe = invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `SARJ_${safe}.pdf`;
}
