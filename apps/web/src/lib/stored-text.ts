/**
 * Web bookings, quotes and contact messages were once saved HTML-encoded
 * ("O&#x27;Brien"). They are saved as typed now; this turns the old rows back
 * into plain text when they are read.
 */
const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#x27;": "'",
  "&#x2F;": "/",
  "&#96;": "`",
};

/** Single pass, so text a customer typed as "&amp;lt;" is only decoded once. */
export function decodeStoredText(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot|#x27|#x2F|#96);/g, (m) => ENTITIES[m]);
}

/** Columns that held customer text in Reservation, Quote and Invoice. */
const TEXT_FIELDS = new Set(
  (
    "firstName lastName email phone pickupLocation dropoffLocation stops specialRequirements " +
    "serviceType serviceDate serviceTime vehicle airline flightNumber flightNote distance duration " +
    "cardType nameOnCard billingAddress zipCode purchaseOrder deptNumber childSeatType returnDateTime " +
    "passengerName pickupTime additionalNotes customerName customerEmail customerPhone"
  ).split(" ")
);
const TEXT_MODELS = new Set(["Reservation", "Quote", "Invoice"]);
const TEXT_RELATIONS = new Set(["reservation", "reservations", "invoice", "invoices"]);

type Row = Record<string, unknown>;

function isPlainObject(v: unknown): v is Row {
  return !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
}

function decodeAll(v: unknown): unknown {
  if (typeof v === "string") return decodeStoredText(v);
  if (Array.isArray(v)) return v.map(decodeAll);
  if (isPlainObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decodeAll(x)]));
  return v;
}

/** The invoice's frozen copy of the booking is JSON text. */
function decodeSnapshot(json: string): string {
  if (!json.includes("&")) return json;
  try {
    return JSON.stringify(decodeAll(JSON.parse(json)));
  } catch {
    return json;
  }
}

function decodeRow(row: Row): void {
  for (const [key, v] of Object.entries(row)) {
    if (typeof v !== "string") {
      if (v && typeof v === "object") decodeResult(null, v);
    } else if (key === "snapshotJson") {
      row[key] = decodeSnapshot(v);
    } else if (TEXT_FIELDS.has(key)) {
      row[key] = decodeStoredText(v);
    }
  }
}

/** Applied to every database result; only bookings, quotes and invoices change. */
export function decodeResult(model: string | null | undefined, result: unknown): unknown {
  if (Array.isArray(result)) {
    for (const item of result) decodeResult(model, item);
  } else if (isPlainObject(result)) {
    if (!model || TEXT_MODELS.has(model)) decodeRow(result);
    else {
      for (const [key, v] of Object.entries(result)) {
        if (TEXT_RELATIONS.has(key)) decodeResult(null, v);
      }
    }
  }
  return result;
}
