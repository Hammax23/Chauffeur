"use client";

import { bookingFleetLikeApp } from "@/lib/fleet-tiers";
import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
} from "react";
import {
  FileText,
  RefreshCw,
  Send,
  Link2,
  Unlink,
  AlertTriangle,
  Copy,
  CopyPlus,
  ExternalLink,
  Trash2,
  Car,
  Clock,
  Users,
  Pencil,
  Plus,
  X,
  Sparkles,
  Hash,
  Download,
  Minus,
  Plane,
  Gift,
  Percent,
  ChevronRight,
  ArrowLeft,
  Package,
  Route,
} from "lucide-react";
import { fleetData, type FleetVehicle } from "@/data/fleet";
import { PARCEL_SERVICE_TYPE } from "@/lib/parcel";
import AdminInvoiceCardPay from "@/components/AdminInvoiceCardPay";
import PlacesAutocomplete from "@/components/PlacesAutocomplete";
import { GoogleMapsProvider } from "@/components/GoogleMapsProvider";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import {
  APP_DEFAULT_GRATUITY_PERCENT,
  APP_GRATUITY_PERCENTS,
  APP_HOURLY_DURATIONS,
  APP_MIN_HOURLY_HOURS,
  applyGratuityThenHst,
  BASE_DISTANCE_KM,
  EXTRA_KM_RATE,
  HST_RATE,
  STOP_CHARGE,
  CHILD_SEAT_CHARGE,
  MEET_GREET_CHARGE,
  BOUQUET_CHARGE,
  AIRPORT_PICKUP_FEE,
  calculateReservationPricing,
  type VehiclePricing,
} from "@/lib/reservation-pricing";

const MANUAL_SERVICE_TYPES = [
  { value: "Point-to-Point transportation", label: "Distance" },
  { value: "Hourly ride", label: "Hourly" },
  { value: PARCEL_SERVICE_TYPE, label: "Parcel" },
] as const;

const MANUAL_PAYMENT_METHODS = [
  "Credit card",
  "Cash",
  "e-Transfer",
  "Debit",
  "Cheque",
  "Invoice / Net terms",
  "Other",
] as const;

type PendingCardCollect = {
  invoiceId: string;
  invoiceNumber: string;
  bookingId: string;
  total: number;
  paymentUrl: string;
  clientSecret: string;
};

const fieldClass =
  "w-full min-h-10 rounded-[10px] border border-[#e2e8f0] px-3 py-2 text-[13px] bg-white text-[#0f172a] placeholder-[#94a3b8] focus:outline-none focus:ring-2 focus:ring-[#c59a4e]/25 focus:border-[#c59a4e]";
const labelClass =
  "block text-[11px] font-semibold text-[#64748b] mb-1";
const goldLabelClass =
  "text-[11px] font-semibold text-[#b8893c]";
const sectionEyebrow =
  "text-[10px] font-bold tracking-[0.12em] uppercase text-[#b8893c] mb-0.5";
const cardClass =
  "bg-white border border-[#ece7dc] rounded-[16px] shadow-[0px_8px_24px_0px_rgba(15,23,41,0.04)] overflow-hidden";
const stepBadgeClass =
  "shrink-0 size-8 rounded-[10px] bg-gradient-to-r from-[#d9b46c] to-[#b8893c] flex items-center justify-center text-white text-[13px] font-extrabold";
const goldBtnClass =
  "inline-flex items-center justify-center gap-2 min-h-10 px-4 rounded-[10px] text-[13px] font-semibold bg-[#c59a4e] text-white shadow-[0px_6px_16px_-4px_rgba(196,153,77,0.35)] hover:brightness-105 disabled:opacity-40";
const secondaryBtnClass =
  "inline-flex items-center justify-center gap-2 min-h-10 px-4 rounded-[10px] text-[13px] font-semibold border border-[#cbd5e1] bg-white text-[#0f172a] hover:bg-[#f8fafc] disabled:opacity-40";

const emptyStandalone = () => ({
  customerName: "",
  customerEmails: [""] as string[],
  customerPhone: "",
  pickupName: "",
  pickupPhone: "",
  waitingTime: "",
  waitingCharge: "",
  /** Discount percent 0–100 — CAD amount derived from subtotal. */
  discountPercent: "",
  serviceType: "Point-to-Point transportation",
  vehicle: "",
  serviceDate: "",
  serviceTime: "",
  pickupLocation: "",
  dropoffLocation: "",
  stops: "",
  passengers: "1",
  childSeats: "0",
  childSeatType: "",
  etr407: "",
  airline: "",
  flightNumber: "",
  flightNote: "",
  distance: "",
  duration: "",
  specialRequirements: "",
  paymentMethodLabel: "Credit card",
  alreadyPaid: false,
});

function splitEmails(raw: string | null | undefined): string[] {
  const parts = String(raw || "")
    .split(/[,;\n]+/)
    .map((e) => e.trim())
    .filter(Boolean);
  return parts.length ? parts : [""];
}

function joinEmails(emails: string[]): string {
  return emails.map((e) => e.trim()).filter(Boolean).join(", ");
}

function splitStops(raw: string | null | undefined): string[] {
  return String(raw || "")
    .split(/[|\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function joinStops(rows: string[]): string {
  return rows.map((s) => s.trim()).filter(Boolean).join(" | ");
}

const MAX_MANUAL_STOPS = 10;

function parseDistanceMeters(raw: string | null | undefined): number {
  const t = String(raw || "").trim().toLowerCase();
  if (!t) return 0;
  const km = t.match(/([\d.]+)\s*km/);
  if (km) return Math.round(Number(km[1]) * 1000);
  const mOnly = t.match(/^([\d.]+)\s*m(?:eters?)?$/);
  if (mOnly) return Math.round(Number(mOnly[1]));
  const n = Number(t.replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return 0;
  // Bare numbers: treat small as km, large as meters.
  return n < 500 ? Math.round(n * 1000) : Math.round(n);
}

function findFleetVehicle(
  list: FleetVehicle[],
  vehicleLabelOrId: string
): FleetVehicle | undefined {
  const key = vehicleLabelOrId.trim().toLowerCase();
  if (!key) return undefined;
  return (
    list.find((v) => v.id === vehicleLabelOrId) ||
    list.find((v) => v.name.toLowerCase() === key) ||
    list.find((v) => (v.dropdownName || "").toLowerCase() === key) ||
    list.find((v) => v.name.toLowerCase().includes(key)) ||
    list.find((v) => (v.dropdownName || "").toLowerCase().includes(key))
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Match Custom Reservation: en-CA date + en-US 12h time. */
function formatServiceFields(date: Date): { serviceDate: string; serviceTime: string } {
  return {
    serviceDate: date.toLocaleDateString("en-CA"),
    serviceTime: date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }),
  };
}

function parseServiceDateTime(
  dateStr: string,
  timeStr: string
): Date | null {
  const d = String(dateStr || "").trim();
  const t = String(timeStr || "").trim();
  if (!d) return null;

  let hours = 0;
  let mins = 0;
  const ampm = t.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (ampm) {
    hours = Number(ampm[1]);
    mins = Number(ampm[2]);
    const ap = ampm[3].toUpperCase();
    if (ap === "PM" && hours < 12) hours += 12;
    if (ap === "AM" && hours === 12) hours = 0;
  } else {
    const m24 = t.match(/^(\d{1,2}):(\d{2})/);
    if (m24) {
      hours = Number(m24[1]);
      mins = Number(m24[2]);
    }
  }

  const datePart = /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : d;
  // Parse as local wall time (avoid UTC shift from Date.parse ISO).
  const [y, mo, day] = datePart.split("-").map(Number);
  if (!y || !mo || !day) return null;
  const dt = new Date(y, mo - 1, day, hours, mins, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/** Loose typing for admin — calendar still works; typing also accepted. */
function parseLooseDateTime(raw: string): Date | null {
  const s = String(raw || "").trim().replace(/\s+/g, " ");
  if (!s) return null;

  // Already split fields style: keep using dedicated parser when possible.
  const native = Date.parse(s);
  if (!Number.isNaN(native)) {
    const d = new Date(native);
    if (!Number.isNaN(d.getTime())) return d;
  }

  // dd/mm/yyyy [h:mm am/pm]
  const dmy = s.match(
    /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM)?)?$/i
  );
  if (dmy) {
    const day = Number(dmy[1]);
    const mo = Number(dmy[2]);
    const y = Number(dmy[3]);
    let h = Number(dmy[4] || 0);
    const mi = Number(dmy[5] || 0);
    const ap = (dmy[6] || "").toUpperCase();
    if (ap === "PM" && h < 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    const dt = new Date(y, mo - 1, day, h, mi, 0, 0);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  // yyyy-mm-dd [HH:mm]
  const iso = s.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?:\s*(AM|PM))?)?$/i
  );
  if (iso) {
    let h = Number(iso[4] || 0);
    const mi = Number(iso[5] || 0);
    const ap = (iso[6] || "").toUpperCase();
    if (ap === "PM" && h < 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    const dt = new Date(
      Number(iso[1]),
      Number(iso[2]) - 1,
      Number(iso[3]),
      h,
      mi,
      0,
      0
    );
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  return null;
}

const BillingDateTimeInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function BillingDateTimeInput(props, ref) {
  return (
    <input
      {...props}
      ref={ref}
      type="text"
      inputMode="text"
      autoComplete="off"
      spellCheck={false}
    />
  );
});

type InvoiceRow = {
  id: string;
  invoiceNumber: string;
  kind: string;
  status: string;
  bookingId: string;
  source?: string;
  reservationId?: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone?: string | null;
  pickupName?: string | null;
  pickupPhone?: string | null;
  total: number;
  currency: string;
  emailStatus: string;
  qbSyncStatus: string;
  dropboxSyncStatus: string;
  pdfUrl: string | null;
  emailedAt: string | null;
  resendCount: number;
  firstViewedAt: string | null;
  lastViewedAt: string | null;
  viewCount: number;
  emailOpenedAt: string | null;
  createdAt: string;
  paid?: boolean;
  paymentHeld?: boolean;
  isDraft?: boolean;
};

type ManualLine = { label: string; amount: string };

const emptyManualLine = (): ManualLine => ({ label: "", amount: "" });

function isWaitingTimeLine(label: string): boolean {
  return /^waiting\s*time/i.test(String(label || "").trim());
}

function isDiscountLine(label: string): boolean {
  return /^discount$/i.test(String(label || "").trim());
}

/** Auto / system fare lines — exact labels only so custom extras never get reclassified. */
function isSystemFareLine(label: string): boolean {
  const t = String(label || "").trim();
  if (!t) return false;
  return (
    /^ride\s*fare$/i.test(t) ||
    /^stops$/i.test(t) ||
    /^child\s*seat\(s\)$/i.test(t) ||
    /^meet\s*&\s*greet$/i.test(t) ||
    /^bouquet of flowers$/i.test(t) ||
    /^airport\s*pickup\s*fee(\s*\(gtaa\))?$/i.test(t) ||
    /^trip\s*charges$/i.test(t) ||
    isWaitingTimeLine(t) ||
    isDiscountLine(t)
  );
}

function lineHasContent(row: ManualLine): boolean {
  return Boolean(row.label.trim() || String(row.amount || "").trim());
}

/** Keep one row per system label (first wins) — stops keystroke duplicate pollution. */
function dedupeSystemLines(rows: ManualLine[]): ManualLine[] {
  const seen = new Set<string>();
  const out: ManualLine[] = [];
  for (const row of rows) {
    if (!isSystemFareLine(row.label)) continue;
    const key = row.label.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out.length ? out : [{ label: "Ride fare", amount: "" }];
}

function splitFareAndExtras(rows: ManualLine[]): {
  system: ManualLine[];
  extras: ManualLine[];
} {
  const systemRaw: ManualLine[] = [];
  const extras: ManualLine[] = [];
  for (const row of rows) {
    if (isSystemFareLine(row.label)) systemRaw.push(row);
    else if (lineHasContent(row)) extras.push(row);
  }
  return {
    system: dedupeSystemLines(systemRaw),
    extras,
  };
}

function mergeSystemAndExtras(
  systemRows: ManualLine[],
  extras: ManualLine[]
): ManualLine[] {
  const base = dedupeSystemLines(systemRows);
  // Extras replace as a list — never fold into system, even if the label looks similar.
  const extraRows = extras.filter(lineHasContent);
  return [...base, ...extraRows];
}

type Integrations = {
  role: string;
  encryptionConfigured: boolean;
  billingHstNumberSet: boolean;
  quickbooks: {
    connected: boolean;
    realmId: string | null;
    connectedAt: string | null;
    connectedByEmail: string | null;
    envReady: boolean;
  };
  dropbox: {
    connected: boolean;
    folderPath: string | null;
    connectedAt: string | null;
    connectedByEmail: string | null;
    envReady: boolean;
  };
};

function badge(status: string) {
  const s = (status || "").toUpperCase();
  const color =
    s === "DONE" || s === "EMAILED" || s === "ISSUED"
      ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
      : s === "FAILED"
        ? "bg-rose-50 text-rose-800 ring-rose-200"
        : s === "SKIPPED" || s === "DRAFT"
          ? "bg-slate-50 text-slate-600 ring-slate-200"
          : "bg-amber-50 text-amber-900 ring-amber-200";
  return (
    <span className={`inline-flex justify-center min-w-[68px] px-1.5 py-0.5 rounded-md text-[10px] font-semibold ring-1 ${color}`}>
      {s || "—"}
    </span>
  );
}

/** List payment badge: Draft | Paid | Unpaid (from snapshot paid flag). */
function paymentStatusBadge(inv: {
  paid?: boolean;
  isDraft?: boolean;
  status?: string;
}) {
  const draft =
    inv.isDraft || String(inv.status || "").toUpperCase() === "DRAFT";
  if (draft) {
    return (
      <span className="inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold ring-1 bg-amber-50 text-amber-900 ring-amber-200">
        DRAFT
      </span>
    );
  }
  if (inv.paid) {
    return (
      <span className="inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold ring-1 bg-emerald-50 text-emerald-800 ring-emerald-200">
        PAID
      </span>
    );
  }
  return (
    <span className="inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold ring-1 bg-rose-50 text-rose-800 ring-rose-200">
      UNPAID
    </span>
  );
}

/** Invoice list date — Toronto local wall time from ISO createdAt. */
function formatInvoiceCreatedAt(iso: string | null | undefined): {
  date: string;
  time: string;
} {
  const raw = String(iso || "").trim();
  if (!raw) return { date: "—", time: "" };
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return { date: "—", time: "" };
  try {
    return {
      date: new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Toronto",
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(d),
      time: new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Toronto",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(d),
    };
  } catch {
    return {
      date: d.toLocaleDateString("en-CA"),
      time: d.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }),
    };
  }
}

export default function AdminBillingPage() {
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [failedCount, setFailedCount] = useState(0);
  const [integrations, setIntegrations] = useState<Integrations | null>(null);
  const [q, setQ] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [matchedCount, setMatchedCount] = useState(0);
  const [listTruncated, setListTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [manualReservationId, setManualReservationId] = useState("");
  const [loadedBookingId, setLoadedBookingId] = useState<string | null>(null);
  const [loadedReservationId, setLoadedReservationId] = useState<string | null>(
    null
  );
  const [manualGratuity, setManualGratuity] = useState("");
  const [standalone, setStandalone] = useState(emptyStandalone);
  const [manualLines, setManualLines] = useState<ManualLine[]>([
    { label: "Ride fare", amount: "" },
  ]);
  /** Customer extras (water, flowers add-on, etc.) — survive fare recalc. */
  const [extraItems, setExtraItems] = useState<ManualLine[]>([]);
  const [fleetVehicles, setFleetVehicles] = useState<FleetVehicle[]>(bookingFleetLikeApp(fleetData));
  const [pendingCard, setPendingCard] = useState<PendingCardCollect | null>(null);
  const [vehicleId, setVehicleId] = useState("");
  const [distanceMeters, setDistanceMeters] = useState(0);
  const [hourlyDuration, setHourlyDuration] = useState(APP_MIN_HOURLY_HOURS);
  const [fareManual, setFareManual] = useState(false);
  const [routeBusy, setRouteBusy] = useState(false);
  const [pickupDateTime, setPickupDateTime] = useState<Date | null>(null);
  const [gratuityPercent, setGratuityPercent] = useState(APP_DEFAULT_GRATUITY_PERCENT);
  const [tipModalOpen, setTipModalOpen] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editingDraftNumber, setEditingDraftNumber] = useState<string | null>(
    null
  );
  const [stopRows, setStopRows] = useState<string[]>([]);
  const [pricingDefaults, setPricingDefaults] = useState({
    baseDistanceKm: BASE_DISTANCE_KM,
    extraKmRate: EXTRA_KM_RATE,
    stop: STOP_CHARGE,
    childSeat: CHILD_SEAT_CHARGE,
    meetGreet: MEET_GREET_CHARGE,
    bouquet: BOUQUET_CHARGE,
    hstRate: HST_RATE,
    airportPickup: AIRPORT_PICKUP_FEE,
  });
  const isCardCollect = /^credit\s*card$/i.test(standalone.paymentMethodLabel);
  const isHourly = standalone.serviceType === "Hourly ride";
  const directionsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedFleetVehicle = useMemo(
    () =>
      findFleetVehicle(fleetVehicles, vehicleId || standalone.vehicle) || null,
    [fleetVehicles, vehicleId, standalone.vehicle]
  );

  useEffect(() => {
    fetch("/api/fleet")
      .then((r) => r.json())
      .then((data: { success?: boolean; vehicles?: FleetVehicle[] }) => {
        if (data?.success && Array.isArray(data.vehicles) && data.vehicles.length > 0) {
          setFleetVehicles(bookingFleetLikeApp(data.vehicles));
        }
      })
      .catch(() => {
        /* keep static fleetData fallback */
      });
    fetch("/api/pricing-config")
      .then((r) => r.json())
      .then((data: { success?: boolean; charges?: Record<string, number> }) => {
        if (!data?.success || !data.charges) return;
        const c = data.charges;
        setPricingDefaults((prev) => ({
          baseDistanceKm: Number(c.baseDistanceKm) || prev.baseDistanceKm,
          extraKmRate: Number(c.extraKmRate) || prev.extraKmRate,
          stop: Number(c.stop) || prev.stop,
          childSeat: Number(c.childSeat) || prev.childSeat,
          meetGreet: Number(c.meetGreet) || prev.meetGreet,
          bouquet: Number(c.bouquet) || prev.bouquet,
          hstRate: Number(c.hstRate) || prev.hstRate,
          airportPickup: Number(c.airportPickup) || prev.airportPickup,
        }));
      })
      .catch(() => {});
  }, []);

  const applyReservationFare = useCallback(() => {
    const vehicle = findFleetVehicle(
      fleetVehicles,
      vehicleId || standalone.vehicle
    );
    if (!vehicle) return false;

    const fleetPricing: VehiclePricing[] = fleetVehicles.map((v) => ({
      id: v.id,
      hourlyRate: v.price,
      basePrice: v.basePrice ?? v.price,
      pricePerKm: v.pricePerKm,
      baseDistanceKm: v.baseDistanceKm,
      extraKmRate: v.extraKmRate ?? v.pricePerKm,
    }));

    const stopCount = String(standalone.stops || "")
      .split(/[|\n]/)
      .map((s) => s.trim())
      .filter(Boolean).length;

    const pricing = calculateReservationPricing(
      {
        vehicleId: vehicle.id,
        bookingMode: isHourly ? "hourly" : "distance",
        distanceMeters: isHourly ? undefined : distanceMeters,
        hourlyDuration: isHourly ? hourlyDuration : undefined,
        stopCount,
        childSeatCount: Math.max(0, Math.floor(Number(standalone.childSeats) || 0)),
        meetGreet: /Meet\s*&\s*Greet:\s*Yes/i.test(
          standalone.specialRequirements || ""
        ),
        bouquetFlowers: /Bouquet of Flowers:\s*Yes/i.test(
          standalone.specialRequirements || ""
        ),
        pickupLocation: standalone.pickupLocation,
        gratuityPercent,
      },
      fleetPricing,
      {
        stop: pricingDefaults.stop,
        childSeat: pricingDefaults.childSeat,
        meetGreet: pricingDefaults.meetGreet,
        bouquet: pricingDefaults.bouquet,
        hstRate: pricingDefaults.hstRate,
        baseDistanceKm: pricingDefaults.baseDistanceKm,
        extraKmRate: pricingDefaults.extraKmRate,
        airportPickup: pricingDefaults.airportPickup,
      }
    );
    if (!pricing || pricing.rideFare <= 0) return false;

    const nextLines: ManualLine[] = [
      { label: "Ride fare", amount: round2(pricing.rideFare).toFixed(2) },
    ];
    if (pricing.stopCharge > 0) {
      nextLines.push({
        label: "Stops",
        amount: round2(pricing.stopCharge).toFixed(2),
      });
    }
    if (pricing.childSeatCharge > 0) {
      nextLines.push({
        label: "Child seat(s)",
        amount: round2(pricing.childSeatCharge).toFixed(2),
      });
    }
    if (pricing.meetGreetCharge > 0) {
      nextLines.push({
        label: "Meet & Greet",
        amount: round2(pricing.meetGreetCharge).toFixed(2),
      });
    }
    if (pricing.bouquetCharge > 0) {
      nextLines.push({
        label: "Bouquet of Flowers",
        amount: round2(pricing.bouquetCharge).toFixed(2),
      });
    }
    if (pricing.airportPickupFee > 0) {
      nextLines.push({
        label: "Airport pickup fee (GTAA)",
        amount: round2(pricing.airportPickupFee).toFixed(2),
      });
    }
    setManualLines(mergeSystemAndExtras(nextLines, extraItems));
    setManualGratuity(round2(pricing.gratuity).toFixed(2));
    return true;
  }, [
    fleetVehicles,
    vehicleId,
    standalone.vehicle,
    standalone.stops,
    standalone.childSeats,
    standalone.specialRequirements,
    standalone.pickupLocation,
    extraItems,
    isHourly,
    distanceMeters,
    hourlyDuration,
    pricingDefaults,
    gratuityPercent,
  ]);

  // Auto route distance when pickup / drop-off / stops change (distance & parcel).
  useEffect(() => {
    if (isHourly) return;
    const origin = standalone.pickupLocation.trim();
    const destination = standalone.dropoffLocation.trim();
    if (origin.length < 5 || destination.length < 5) return;

    if (directionsTimer.current) clearTimeout(directionsTimer.current);
    directionsTimer.current = setTimeout(() => {
      const waypoints = String(standalone.stops || "")
        .split(/[|\n]/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 3);
      setRouteBusy(true);
      fetch("/api/places/directions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin,
          destination,
          waypoints: waypoints.length ? waypoints : undefined,
        }),
      })
        .then((r) => r.json())
        .then(
          (data: {
            success?: boolean;
            distanceMeters?: number | null;
            distanceText?: string;
            durationText?: string;
          }) => {
            if (!data?.success || !data.distanceMeters) return;
            setDistanceMeters(Number(data.distanceMeters) || 0);
            setStandalone((s) => ({
              ...s,
              distance: data.distanceText || s.distance,
              duration: data.durationText || s.duration,
            }));
            setFareManual(false);
          }
        )
        .catch(() => {})
        .finally(() => setRouteBusy(false));
    }, 550);

    return () => {
      if (directionsTimer.current) clearTimeout(directionsTimer.current);
    };
  }, [
    isHourly,
    standalone.pickupLocation,
    standalone.dropoffLocation,
    standalone.stops,
  ]);

  // Recalc fare like Custom Reservation when vehicle / distance / hours change.
  useEffect(() => {
    if (fareManual) return;
    if (!selectedFleetVehicle) return;
    if (!isHourly && distanceMeters <= 0) return;
    applyReservationFare();
  }, [
    fareManual,
    selectedFleetVehicle,
    isHourly,
    distanceMeters,
    hourlyDuration,
    applyReservationFare,
  ]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      // Normalize: one date filled → that day only; from>to → swap.
      let from = dateFrom.trim();
      let to = dateTo.trim();
      if (from && !to) to = from;
      if (to && !from) from = to;
      if (from && to && from > to) {
        const tmp = from;
        from = to;
        to = tmp;
      }
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const qs = params.toString();
      const [invRes, intRes] = await Promise.all([
        fetch(`/api/admin/billing/invoices${qs ? `?${qs}` : ""}`, {
          credentials: "include",
        }),
        fetch("/api/admin/billing/integrations", { credentials: "include" }),
      ]);
      const invJson = await invRes.json();
      const intJson = await intRes.json();
      if (invJson.success) {
        setInvoices(invJson.invoices || []);
        setFailedCount(invJson.failedCount || 0);
        setMatchedCount(
          typeof invJson.matchedCount === "number"
            ? invJson.matchedCount
            : (invJson.invoices || []).length
        );
        setListTruncated(Boolean(invJson.truncated));
      }
      if (intJson.success) setIntegrations(intJson);
    } catch {
      setMessage("Failed to load billing data");
    } finally {
      setLoading(false);
    }
  }, [q, dateFrom, dateTo]);

  useEffect(() => {
    void load();
  }, [load]);

  async function postAction(body: Record<string, unknown>, successMessage = "Done") {
    setBusyId(String(body.invoiceId || body.action || "x"));
    setMessage("");
    try {
      const res = await fetch("/api/admin/billing/invoices", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!json.success) {
        setMessage(json.error || "Action failed");
        return;
      }

      await load();
      setMessage(successMessage);
    } catch {
      setMessage("Network error");
    } finally {
      setBusyId(null);
    }
  }

  /** Lets the admin confirm or change the address before a copy goes out. */
  function resendInvoice(inv: InvoiceRow) {
    const entered = window.prompt(
      `Send a copy of invoice ${inv.invoiceNumber} to:`,
      inv.customerEmail
    );
    if (entered === null) return;
    const toEmail = entered.trim();
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(toEmail)) {
      setMessage("Invoice not sent: enter one valid email address.");
      return;
    }
    void postAction(
      { action: "resend", invoiceId: inv.id, toEmail },
      `Invoice ${inv.invoiceNumber} sent to ${toEmail}`
    );
  }

  async function loadReservationIntoForm() {
    const key = manualReservationId.trim();
    if (!key) return;
    setBusyId("load_reservation");
    setMessage("");
    setPendingCard(null);
    try {
      const res = await fetch("/api/admin/billing/invoices", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "load_reservation", bookingId: key }),
      });
      const json = await res.json();
      if (!json.success || !json.reservation) {
        setMessage(json.error || "Reservation not found");
        return;
      }
      const r = json.reservation as {
        id: string;
        bookingId: string;
        status?: string;
        customerName: string;
        customerEmail: string;
        customerPhone: string;
        serviceType: string;
        vehicle: string;
        serviceDate: string;
        serviceTime: string;
        pickupLocation: string;
        dropoffLocation: string;
        stops: string;
        passengers: string;
        childSeats?: string;
        childSeatType?: string;
        etr407?: string;
        airline?: string;
        flightNumber?: string;
        flightNote?: string;
        distance?: string;
        duration?: string;
        specialRequirements?: string;
        paymentStatus: string;
        gratuity?: number;
        discountAmount?: number;
        bookingTotal?: number;
        lines: { label: string; amount: number }[];
        existingInvoice?: {
          id: string;
          invoiceNumber: string;
          emailStatus: string;
          total: number;
          paid: boolean;
        } | null;
      };

      // Always fill the form from the reservation (never skip the form).
      // Loading a booking starts a new issue path — don't keep an unrelated draft id.
      setEditingDraftId(null);
      setEditingDraftNumber(null);
      setLoadedBookingId(r.bookingId);
      setLoadedReservationId(r.id);
      const matched = findFleetVehicle(fleetVehicles, r.vehicle || "");
      setVehicleId(matched?.id || "");
      setDistanceMeters(parseDistanceMeters(r.distance));
      setFareManual(true); // keep booking’s stored fare until staff changes vehicle/route
      setPickupDateTime(parseServiceDateTime(r.serviceDate, r.serviceTime));
      setStopRows(splitStops(r.stops));
      setStandalone({
        customerName: r.customerName,
        customerEmails: splitEmails(r.customerEmail),
        customerPhone: r.customerPhone,
        pickupName: "",
        pickupPhone: "",
        waitingTime: "",
        waitingCharge: "",
        discountPercent: (() => {
          const amt = Number(r.discountAmount) || 0;
          if (amt <= 0) return "";
          const sub = (r.lines || [])
            .filter((l) => !isDiscountLine(l.label))
            .reduce((s, l) => s + (Number(l.amount) || 0), 0);
          if (sub <= 0) return "";
          const pct = Math.round((amt / sub) * 10000) / 100;
          return pct > 0 ? String(pct) : "";
        })(),
        serviceType: r.serviceType || "Point-to-Point transportation",
        vehicle: r.vehicle,
        serviceDate: r.serviceDate,
        serviceTime: r.serviceTime,
        pickupLocation: r.pickupLocation,
        dropoffLocation: r.dropoffLocation,
        stops: joinStops(splitStops(r.stops)),
        passengers: r.passengers || "1",
        childSeats: r.childSeats || "0",
        childSeatType: r.childSeatType || "",
        etr407: r.etr407 || "",
        airline: r.airline || "",
        flightNumber: r.flightNumber || "",
        flightNote: r.flightNote || "",
        distance: r.distance || "",
        duration: r.duration || "",
        specialRequirements: r.specialRequirements || "",
        paymentMethodLabel: "Credit card",
        alreadyPaid: false,
      });
      {
        const loaded = r.lines?.length
          ? r.lines
              .filter((l) => !isDiscountLine(l.label))
              .map((l) => ({
                label: l.label,
                amount: String(l.amount),
              }))
          : [{ label: "Ride fare", amount: "" }];
        const { system, extras } = splitFareAndExtras(loaded);
        setExtraItems(extras);
        setManualLines(mergeSystemAndExtras(system, extras));
      }
      setManualGratuity(
        r.gratuity && r.gratuity > 0 ? String(r.gratuity) : ""
      );
      // Infer tip % from booking when possible (default 18).
      if (r.gratuity && r.gratuity > 0 && r.lines?.length) {
        const sub = r.lines.reduce((s, l) => s + (Number(l.amount) || 0), 0);
        if (sub > 0) {
          const pct = Math.round((r.gratuity / sub) * 100);
          const nearest =
            APP_GRATUITY_PERCENTS.find((p) => Math.abs(p - pct) <= 1) ||
            (pct >= APP_DEFAULT_GRATUITY_PERCENT ? pct : APP_DEFAULT_GRATUITY_PERCENT);
          setGratuityPercent(
            Math.min(100, Math.max(APP_DEFAULT_GRATUITY_PERCENT, nearest))
          );
        } else {
          setGratuityPercent(APP_DEFAULT_GRATUITY_PERCENT);
        }
      } else {
        setGratuityPercent(APP_DEFAULT_GRATUITY_PERCENT);
      }

      const unpaidExisting =
        r.existingInvoice && !r.existingInvoice.paid ? r.existingInvoice : null;
      const paidNote =
        String(r.paymentStatus || "").toUpperCase() === "PAID"
          ? " (booking already marked PAID — review carefully)"
          : "";
      const priorPaidNote = r.existingInvoice?.paid
        ? ` Prior invoice ${r.existingInvoice.invoiceNumber} is paid.`
        : "";
      const totalHint =
        r.bookingTotal && r.bookingTotal > 0
          ? ` Booking total $${r.bookingTotal.toFixed(2)}.`
          : "";

      if (unpaidExisting) {
        // Form is filled for review; resume collect on the existing invoice for THIS booking only.
        setMessage(
          `Loaded ${r.bookingId} — form filled. Unpaid ${unpaidExisting.invoiceNumber} ($${Number(unpaidExisting.total).toFixed(2)}) already exists for this booking — collect below (or delete it from the list to re-issue).${paidNote}${totalHint}`
        );
        document.getElementById("create-manual-invoice")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
        await beginPaymentCollect({
          invoiceId: unpaidExisting.id,
          invoiceNumber: unpaidExisting.invoiceNumber,
          bookingId: r.bookingId,
          total: Number(unpaidExisting.total),
        });
        return;
      }

      setMessage(
        `Loaded ${r.bookingId} into Create manual invoice — review & Create & collect payment.${paidNote}${priorPaidNote}${totalHint}`
      );
      document.getElementById("create-manual-invoice")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    } catch {
      setMessage("Network error loading reservation");
    } finally {
      setBusyId(null);
    }
  }

  async function beginPaymentCollect(opts: {
    invoiceId: string;
    invoiceNumber: string;
    bookingId: string;
    total: number;
  }) {
    setPendingCard(null);
    const [linkRes, piRes] = await Promise.all([
      fetch("/api/admin/billing/invoices", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_payment_link",
          invoiceId: opts.invoiceId,
          returnBaseUrl: window.location.origin,
        }),
      }),
      fetch("/api/admin/billing/invoices", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_payment_intent",
          invoiceId: opts.invoiceId,
        }),
      }),
    ]);
    const linkJson = await linkRes.json();
    const piJson = await piRes.json();
    if (!linkJson.success || !piJson.success) {
      setMessage(
        linkJson.error ||
          piJson.error ||
          "Invoice created but payment setup failed — retry from the invoice list."
      );
      await load();
      return;
    }
    setPendingCard({
      invoiceId: opts.invoiceId,
      invoiceNumber: opts.invoiceNumber,
      bookingId: opts.bookingId,
      total: opts.total,
      paymentUrl: String(linkJson.url),
      clientSecret: String(piJson.clientSecret),
    });
    setMessage(
      `${opts.invoiceNumber} ready — collect payment below, or use Email to client to send the invoice with a pay button.`
    );
    await load();
  }

  async function connect(provider: "QUICKBOOKS" | "DROPBOX") {
    setMessage("");
    const res = await fetch("/api/admin/billing/integrations", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "connect", provider }),
    });
    const json = await res.json();
    if (!json.success) {
      setMessage(json.error || "Connect failed (owner only)");
      return;
    }
    window.location.href = json.url;
  }

  async function disconnect(provider: "QUICKBOOKS" | "DROPBOX") {
    if (!confirm(`Disconnect ${provider}? Only the owner should do this.`)) return;
    const res = await fetch("/api/admin/billing/integrations", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "disconnect", provider }),
    });
    const json = await res.json();
    if (!json.success) setMessage(json.error || "Disconnect failed");
    else {
      setMessage("Disconnected");
      await load();
    }
  }

  const isOwner = integrations?.role === "OWNER";

  const manualSubtotal = manualLines.reduce((s, l) => {
    if (isDiscountLine(l.label)) return s;
    const n = Number(l.amount);
    return s + (Number.isFinite(n) ? n : 0);
  }, 0);
  // Percent → CAD (capped 0–100%, amount capped at subtotal).
  const manualDiscountPercent = Math.min(
    100,
    Math.max(0, Number(standalone.discountPercent) || 0)
  );
  const manualDiscount =
    manualDiscountPercent > 0 && manualSubtotal > 0
      ? round2(Math.min(manualSubtotal, (manualSubtotal * manualDiscountPercent) / 100))
      : 0;
  const manualAfterDiscount = round2(Math.max(0, manualSubtotal - manualDiscount));
  const manualGratNum = Math.max(0, Number(manualGratuity) || 0);
  // Grat stays on pre-discount subtotal; HST on (afterDiscount + grat).
  const manualTax =
    manualGratNum > 0.0001
      ? (() => {
          const taxable = round2(manualAfterDiscount + manualGratNum);
          const hst = round2(taxable * (pricingDefaults.hstRate || HST_RATE));
          return { hst, total: round2(taxable + hst) };
        })()
      : (() => {
          const hst = round2(manualAfterDiscount * (pricingDefaults.hstRate || HST_RATE));
          return { hst, total: round2(manualAfterDiscount + hst) };
        })();
  const manualHst = manualTax.hst;
  const manualTotal = manualTax.total;

  function clearManualForm() {
    setStandalone(emptyStandalone());
    setManualLines([{ label: "Ride fare", amount: "" }]);
    setExtraItems([]);
    setManualGratuity("");
    setLoadedBookingId(null);
    setLoadedReservationId(null);
    setManualReservationId("");
    setVehicleId("");
    setDistanceMeters(0);
    setHourlyDuration(APP_MIN_HOURLY_HOURS);
    setFareManual(false);
    setPickupDateTime(null);
    setGratuityPercent(APP_DEFAULT_GRATUITY_PERCENT);
    setTipModalOpen(false);
    setEditingDraftId(null);
    setEditingDraftNumber(null);
    setStopRows([]);
  }

  /** Update extra items and keep Charges / totals in sync (extras list is source of truth). */
  function applyExtraItems(next: ManualLine[]) {
    setExtraItems(next);
    setFareManual(true);
    setManualLines((prev) =>
      mergeSystemAndExtras(dedupeSystemLines(prev), next)
    );
  }

  /** Charges sidebar edits — rebuild system+extras cleanly so rows never accumulate. */
  function syncChargesLines(next: ManualLine[]) {
    setFareManual(true);
    const { system, extras } = splitFareAndExtras(next);
    setExtraItems(extras);
    setManualLines(mergeSystemAndExtras(system, extras));
  }

  function syncStops(next: string[]) {
    setStopRows(next);
    setFareManual(false);
    setStandalone((s) => ({ ...s, stops: joinStops(next) }));
  }

  function buildStandalonePayload() {
    const lines = manualLines
      .map((l) => ({
        label: l.label.trim(),
        amount: Number(l.amount),
      }))
      .filter(
        (l) =>
          l.label &&
          !isDiscountLine(l.label) &&
          Number.isFinite(l.amount) &&
          Math.abs(l.amount) > 0.0001
      );

    const customerEmail = joinEmails(standalone.customerEmails);
    const {
      customerEmails: _emails,
      discountPercent: _discountPercent,
      waitingCharge: _waitingCharge,
      ...standaloneRest
    } = standalone;
    return {
      ...standaloneRest,
      customerEmail,
      ...(loadedBookingId ? { bookingId: loadedBookingId } : {}),
      ...(loadedReservationId ? { reservationId: loadedReservationId } : {}),
      ...(editingDraftId ? { draftId: editingDraftId } : {}),
      alreadyPaid: isCardCollect ? false : standalone.alreadyPaid,
      passengers: standalone.passengers.trim()
        ? Number(standalone.passengers)
        : undefined,
      childSeats: Number(standalone.childSeats) || 0,
      gratuity: manualGratNum > 0 ? manualGratNum : 0,
      discountPercent: manualDiscountPercent > 0 ? manualDiscountPercent : 0,
      discountAmount: manualDiscount > 0 ? manualDiscount : 0,
      lines,
    };
  }

  function applyGratuityPercent(pct: number) {
    const next = Math.max(APP_DEFAULT_GRATUITY_PERCENT, Math.round(pct));
    setGratuityPercent(next);
    setTipModalOpen(false);
    // Recompute flat CAD grat from current pre-tax lines (same as reservation).
    const sub = manualLines.reduce((s, l) => {
      const n = Number(l.amount);
      return s + (Number.isFinite(n) ? n : 0);
    }, 0);
    if (sub > 0) {
      const computed = applyGratuityThenHst(
        sub,
        next,
        pricingDefaults.hstRate || HST_RATE
      );
      setManualGratuity(round2(computed.gratuity).toFixed(2));
    }
    // If vehicle/route known, also refresh ride lines at the new tip %.
    if (!fareManual && selectedFleetVehicle) {
      setFareManual(false);
    }
  }

  async function issueStandalone() {
    setBusyId("issue_standalone");
    setMessage("");
    setPendingCard(null);
    try {
      const payload = buildStandalonePayload();
      if (!String(payload.customerEmail || "").includes("@")) {
        setMessage("Add at least one valid customer email");
        setBusyId(null);
        return;
      }
      if (!payload.lines.length) {
        setMessage("Add at least one line item with an amount");
        setBusyId(null);
        return;
      }

      const res = await fetch("/api/admin/billing/invoices", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "issue_standalone", ...payload }),
      });
      const json = await res.json();
      if (!json.success) {
        setMessage(json.error || "Failed to issue manual invoice");
        return;
      }

      if (json.deferDelivery) {
        setEditingDraftId(null);
        setEditingDraftNumber(null);
        await load();
        await beginPaymentCollect({
          invoiceId: String(json.invoiceId),
          invoiceNumber: String(json.invoiceNumber),
          bookingId: String(json.bookingId),
          total: Number(json.total),
        });
        return;
      }

      setMessage(
        `Issued ${json.invoiceNumber} · ${json.bookingId} · $${Number(json.total).toFixed(2)} · email sent`
      );
      clearManualForm();
      await load();
    } catch {
      setMessage("Network error");
    } finally {
      setBusyId(null);
    }
  }

  async function saveDraft() {
    setBusyId("save_draft");
    setMessage("");
    try {
      const payload = buildStandalonePayload();
      if (!String(payload.customerName || "").trim()) {
        setMessage("Customer name is required to save a draft");
        setBusyId(null);
        return;
      }
      if (!payload.lines.length) {
        setMessage("Add at least one line item with an amount");
        setBusyId(null);
        return;
      }

      const res = await fetch("/api/admin/billing/invoices", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_draft", ...payload }),
      });
      const json = await res.json();
      if (!json.success) {
        setMessage(json.error || "Failed to save draft");
        return;
      }

      setEditingDraftId(String(json.invoiceId));
      setEditingDraftNumber(String(json.invoiceNumber));
      setLoadedBookingId(String(json.bookingId));
      setMessage(
        `Draft saved · ${json.invoiceNumber} · ${json.bookingId} · $${Number(json.total).toFixed(2)} (no email)`
      );
      await load();
    } catch {
      setMessage("Network error");
    } finally {
      setBusyId(null);
    }
  }

  async function loadInvoiceIntoForm(invoiceId: string, opts?: { asNewDraft?: boolean }) {
    setBusyId(`load_invoice_${invoiceId}`);
    setMessage("");
    setPendingCard(null);
    try {
      const res = await fetch("/api/admin/billing/invoices", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "load_invoice", invoiceId }),
      });
      const json = await res.json();
      if (!json.success || !json.invoice) {
        setMessage(json.error || "Could not load invoice");
        return;
      }
      const inv = json.invoice as {
        id: string;
        invoiceNumber: string;
        bookingId: string;
        reservationId: string | null;
        isDraft: boolean;
        customerName: string;
        customerEmail: string;
        customerPhone: string;
        pickupName?: string;
        pickupPhone?: string;
        waitingTime?: string;
        serviceType: string;
        vehicle: string;
        serviceDate: string;
        serviceTime: string;
        pickupLocation: string;
        dropoffLocation: string;
        stops: string;
        passengers: string;
        childSeats: string;
        childSeatType: string;
        etr407: string;
        airline: string;
        flightNumber: string;
        flightNote: string;
        distance: string;
        duration: string;
        specialRequirements: string;
        paymentMethodLabel: string;
        gratuity: number;
        discountAmount?: number;
        discountPercent?: number;
        lines: { label: string; amount: number }[];
      };

      const payMethod =
        MANUAL_PAYMENT_METHODS.find(
          (m) => m.toLowerCase() === String(inv.paymentMethodLabel || "").toLowerCase()
        ) ||
        (String(inv.paymentMethodLabel || "").trim() || "Credit card");

      const loadedStops = splitStops(inv.stops);
      setStopRows(loadedStops);
      setStandalone({
        ...emptyStandalone(),
        customerName: inv.customerName || "",
        customerEmails: splitEmails(inv.customerEmail),
        customerPhone: inv.customerPhone || "",
        pickupName: inv.pickupName || "",
        pickupPhone: inv.pickupPhone || "",
        waitingTime: inv.waitingTime || "",
        waitingCharge: (() => {
          const waitLine = (inv.lines || []).find((l) =>
            isWaitingTimeLine(l.label)
          );
          return waitLine && Number(waitLine.amount) > 0
            ? String(waitLine.amount)
            : "";
        })(),
        discountPercent: (() => {
          const stored = Number(inv.discountPercent) || 0;
          if (stored > 0) return String(Math.min(100, stored));
          const amt = Number(inv.discountAmount) || 0;
          if (amt <= 0) return "";
          const sub = (inv.lines || [])
            .filter((l) => !isDiscountLine(l.label))
            .reduce((s, l) => s + (Number(l.amount) || 0), 0);
          if (sub <= 0) return "";
          const pct = Math.round((amt / sub) * 10000) / 100;
          return pct > 0 ? String(pct) : "";
        })(),
        serviceType: inv.serviceType || "Point-to-Point transportation",
        vehicle: inv.vehicle || "",
        serviceDate: inv.serviceDate || "",
        serviceTime: inv.serviceTime || "",
        pickupLocation: inv.pickupLocation || "",
        dropoffLocation: inv.dropoffLocation || "",
        stops: joinStops(loadedStops),
        passengers: inv.passengers || "1",
        childSeats: inv.childSeats || "0",
        childSeatType: inv.childSeatType || "",
        etr407: inv.etr407 || "",
        airline: inv.airline || "",
        flightNumber: inv.flightNumber || "",
        flightNote: inv.flightNote || "",
        distance: inv.distance || "",
        duration: inv.duration || "",
        specialRequirements: inv.specialRequirements || "",
        paymentMethodLabel: payMethod,
        alreadyPaid: !/^credit\s*card$/i.test(payMethod),
      });

      const lines =
        Array.isArray(inv.lines) && inv.lines.length
          ? inv.lines
              .filter((l) => !isDiscountLine(l.label))
              .map((l) => ({
                label: l.label,
                amount: Number.isFinite(l.amount) ? String(l.amount) : "",
              }))
          : [{ label: "Ride fare", amount: "" }];
      {
        const { system, extras } = splitFareAndExtras(lines);
        setExtraItems(extras);
        setManualLines(mergeSystemAndExtras(system, extras));
      }
      setManualGratuity(
        inv.gratuity > 0 ? round2(inv.gratuity).toFixed(2) : ""
      );

      const lineSub = lines.reduce((s, l) => {
        const n = Number(l.amount);
        return s + (Number.isFinite(n) ? n : 0);
      }, 0);
      if (lineSub > 0 && inv.gratuity > 0) {
        const pct = Math.round((inv.gratuity / lineSub) * 100);
        setGratuityPercent(
          APP_GRATUITY_PERCENTS.includes(pct as (typeof APP_GRATUITY_PERCENTS)[number])
            ? pct
            : Math.max(APP_DEFAULT_GRATUITY_PERCENT, pct || APP_DEFAULT_GRATUITY_PERCENT)
        );
      } else {
        setGratuityPercent(APP_DEFAULT_GRATUITY_PERCENT);
      }

      const fleetMatch = findFleetVehicle(fleetVehicles, inv.vehicle || "");
      setVehicleId(fleetMatch?.id || "");
      setDistanceMeters(parseDistanceMeters(inv.distance));
      if (/hourly/i.test(inv.serviceType || "")) {
        const hrs = Number(String(inv.duration || "").match(/([\d.]+)/)?.[1]);
        if (Number.isFinite(hrs) && hrs > 0) {
          setHourlyDuration(Math.max(APP_MIN_HOURLY_HOURS, Math.round(hrs)));
        }
      }
      setFareManual(true);
      setPickupDateTime(parseServiceDateTime(inv.serviceDate, inv.serviceTime));

      if (opts?.asNewDraft) {
        // Duplicate already created a new DRAFT — keep editing that new id.
        setEditingDraftId(inv.id);
        setEditingDraftNumber(inv.invoiceNumber);
        setLoadedBookingId(inv.bookingId);
        setLoadedReservationId(null);
      } else if (inv.isDraft) {
        setEditingDraftId(inv.id);
        setEditingDraftNumber(inv.invoiceNumber);
        setLoadedBookingId(inv.bookingId);
        setLoadedReservationId(inv.reservationId || null);
      } else {
        // Loading a issued invoice for reference — do not overwrite it; treat as new form copy.
        setEditingDraftId(null);
        setEditingDraftNumber(null);
        setLoadedBookingId(null);
        setLoadedReservationId(null);
      }

      setMessage(
        inv.isDraft || opts?.asNewDraft
          ? `Editing draft ${inv.invoiceNumber} — Save draft or Create & collect when ready`
          : `Copied ${inv.invoiceNumber} into form — Save as Draft or Create & collect (new invoice)`
      );

      document
        .getElementById("create-manual-invoice")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch {
      setMessage("Network error");
    } finally {
      setBusyId(null);
    }
  }

  async function duplicateInvoice(invoiceId: string) {
    setBusyId(`dup_${invoiceId}`);
    setMessage("");
    setPendingCard(null);
    try {
      const res = await fetch("/api/admin/billing/invoices", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "duplicate_invoice", invoiceId }),
      });
      const json = await res.json();
      if (!json.success) {
        setMessage(json.error || "Duplicate failed");
        return;
      }
      setMessage(
        `Duplicated ${json.fromInvoiceNumber} → draft ${json.invoiceNumber}`
      );
      await load();
      await loadInvoiceIntoForm(String(json.invoiceId), { asNewDraft: true });
    } catch {
      setMessage("Network error");
    } finally {
      setBusyId(null);
    }
  }

  async function onCardPaid(paymentIntentId: string) {
    if (!pendingCard) return;
    setBusyId("confirm_paid");
    try {
      const res = await fetch("/api/admin/billing/invoices", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm_manual_paid",
          invoiceId: pendingCard.invoiceId,
          paymentIntentId,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setMessage(json.error || "Paid but invoice email failed to queue");
      } else {
        setMessage(
          `Payment OK · ${pendingCard.invoiceNumber} · invoice email sending to customer`
        );
        setPendingCard(null);
        clearManualForm();
        await load();
      }
    } catch {
      setMessage("Network error after payment");
    } finally {
      setBusyId(null);
    }
  }

  async function emailPaymentLink() {
    if (!pendingCard) return;
    const found = invoices.find((i) => i.id === pendingCard.invoiceId);
    const entered = window.prompt(
      `Email the payment link for ${pendingCard.invoiceNumber} to:`,
      found?.customerEmail || standalone.customerEmails[0] || ""
    );
    if (entered === null) return;
    const toEmail = entered.trim();
    if (!toEmail) {
      setMessage("Payment link not sent: enter an email address.");
      return;
    }
    await postAction(
      {
        action: "email_payment_link",
        invoiceId: pendingCard.invoiceId,
        toEmail,
        returnBaseUrl: window.location.origin,
      },
      `Payment link for ${pendingCard.invoiceNumber} emailed to ${toEmail}`
    );
  }

  async function copyPaymentLink() {
    if (!pendingCard?.paymentUrl) return;
    try {
      await navigator.clipboard.writeText(pendingCard.paymentUrl);
      setMessage("Payment link copied");
    } catch {
      setMessage("Could not copy — select the link manually");
    }
  }

  const statusChipLabel = editingDraftId
    ? `Draft · ${editingDraftNumber || "editing"}`
    : loadedBookingId
      ? `Loaded · ${loadedBookingId}`
      : "Unsaved · New invoice";

  return (
    <GoogleMapsProvider>
      <div className="min-h-screen bg-[#f6f4ef]">
      <div className="p-4 sm:p-6 lg:p-10 w-full max-w-[1440px] mx-auto space-y-6 lg:space-y-7">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[12.5px] text-[#94a3b8]">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="font-medium">Billing</span>
              <span className="text-[#cbd5e1]">/</span>
              <span className="font-medium">Invoices</span>
              <span className="text-[#cbd5e1]">/</span>
              <span className="font-semibold text-[#b8893c]">New manual invoice</span>
            </div>
            <h1 className="text-[28px] sm:text-[32px] font-extrabold text-[#0f172a] tracking-[-0.02em] leading-tight">
              Create manual invoice
            </h1>
            <p className="text-[14px] text-[#64748b]">
              Fill fields yourself or load a booking. Save as Draft anytime. Duplicate
              from the list. Credit card → the paid invoice is emailed after payment.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#475569] shadow-sm">
              <span className="size-1.5 rounded-full bg-[#eab308]" />
              {statusChipLabel}
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium bg-white border border-[#ece7dc] text-[#0f172a] hover:bg-white/80"
            >
              <RefreshCw className="w-4 h-4" />
              Refresh
            </button>
          </div>
        </div>

        {failedCount > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              {failedCount} invoice(s) have a failed email/QB/Dropbox sync. Use Retry below.
            </span>
          </div>
        )}

        {message && (
          <div className="rounded-lg bg-slate-900 text-white text-sm px-4 py-2">{message}</div>
        )}

        {/* Integrations */}
        <section className="space-y-2">
          {(!integrations?.encryptionConfigured ||
            !integrations?.billingHstNumberSet) && (
            <div className="space-y-1.5">
              {!integrations?.encryptionConfigured && (
                <p className="text-[12px] text-rose-700">
                  Set <code className="text-[11px]">INTEGRATION_TOKEN_ENCRYPTION_KEY</code> before
                  connecting QuickBooks/Dropbox.
                </p>
              )}
              {!integrations?.billingHstNumberSet && (
                <p className="text-[12px] text-amber-800">
                  Set <code className="text-[11px]">BILLING_HST_NUMBER</code> so tax invoices show
                  your CRA registration.
                </p>
              )}
            </div>
          )}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 rounded-[14px] border border-[#ece7dc] bg-white/80 px-3.5 py-2.5">
            <p className="text-[10.5px] font-bold tracking-[0.12em] uppercase text-[#94a3b8] shrink-0 sm:pr-1">
              Archives
            </p>
            <div className="hidden sm:block h-4 w-px bg-[#ece7dc] shrink-0" />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 flex-1 min-w-0">
              <div className="inline-flex items-center gap-2 min-w-0">
                <span className="text-[13px] font-semibold text-[#0f172a]">
                  QuickBooks
                </span>
                {badge(integrations?.quickbooks.connected ? "DONE" : "PENDING")}
                <span className="text-[11px] text-[#64748b] truncate max-w-[10rem] sm:max-w-[14rem]">
                  {integrations?.quickbooks.connected
                    ? `Connected${integrations.quickbooks.connectedByEmail ? ` · ${integrations.quickbooks.connectedByEmail}` : ""}`
                    : "OAuth required"}
                </span>
                {isOwner &&
                  (!integrations?.quickbooks.connected ? (
                    <button
                      type="button"
                      disabled={!integrations?.quickbooks.envReady}
                      onClick={() => void connect("QUICKBOOKS")}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#b8893c] hover:underline disabled:opacity-40"
                    >
                      <Link2 className="w-3 h-3" />
                      Connect
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void disconnect("QUICKBOOKS")}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline"
                    >
                      <Unlink className="w-3 h-3" />
                      Disconnect
                    </button>
                  ))}
              </div>
              <div className="hidden sm:block h-4 w-px bg-[#ece7dc] shrink-0" />
              <div className="inline-flex items-center gap-2 min-w-0">
                <span className="text-[13px] font-semibold text-[#0f172a]">
                  Dropbox
                </span>
                {badge(integrations?.dropbox.connected ? "DONE" : "PENDING")}
                <span className="text-[11px] text-[#64748b] truncate max-w-[10rem] sm:max-w-[14rem]">
                  {integrations?.dropbox.folderPath || "Invoices folder"}
                </span>
                {isOwner &&
                  (!integrations?.dropbox.connected ? (
                    <button
                      type="button"
                      disabled={!integrations?.dropbox.envReady}
                      onClick={() => void connect("DROPBOX")}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#b8893c] hover:underline disabled:opacity-40"
                    >
                      <Link2 className="w-3 h-3" />
                      Connect
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void disconnect("DROPBOX")}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline"
                    >
                      <Unlink className="w-3 h-3" />
                      Disconnect
                    </button>
                  ))}
              </div>
            </div>
          </div>
        </section>

        {/* Standalone manual invoice (+ optional load from booking) */}
        <section id="create-manual-invoice" className="space-y-6">
          {/* Quick Start — slim navy bar */}
          <div className="rounded-[14px] bg-gradient-to-r from-[#0f172a] to-[#24314f] px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="size-8 rounded-[9px] bg-gradient-to-br from-[#d9b46c] to-[#b8893c] flex items-center justify-center">
                <Sparkles className="w-3.5 h-3.5 text-[#0f172a]" strokeWidth={2.25} />
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-white leading-tight">
                  Load reservation
                </p>
                <p className="text-[10.5px] text-[#8592aa] leading-tight hidden sm:block">
                  Booking ID → guest, trip &amp; fare
                </p>
              </div>
            </div>
            <div className="flex-1 flex items-center gap-2 min-w-0">
              <div className="flex-1 flex items-center gap-2 min-h-10 rounded-[10px] bg-white/[0.06] border border-white/15 px-3">
                <Hash className="w-3.5 h-3.5 text-[#8592aa] shrink-0" />
                <input
                  value={manualReservationId}
                  onChange={(e) => setManualReservationId(e.target.value)}
                  placeholder="SARJ-MWTJ66FC575"
                  className="flex-1 bg-transparent border-0 outline-none text-[13px] text-white placeholder-[#8592aa] font-medium tracking-wide min-w-0"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void loadReservationIntoForm();
                    }
                  }}
                />
              </div>
              <button
                type="button"
                disabled={
                  !manualReservationId.trim() || busyId === "load_reservation"
                }
                onClick={() => void loadReservationIntoForm()}
                className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 rounded-[10px] text-[13px] font-semibold bg-[#c59a4e] text-white whitespace-nowrap hover:brightness-105 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                {busyId === "load_reservation" ? "Loading…" : "Load"}
              </button>
            </div>
          </div>

          {(editingDraftId || loadedBookingId) && (
            <div className="rounded-[14px] border border-[#c59a4e]/35 bg-[#c59a4e]/10 px-4 py-3 text-[13px] text-[#5c4a1f] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <p>
                {editingDraftId ? (
                  <>
                    Editing draft{" "}
                    <span className="font-semibold text-[#8B6914]">
                      {editingDraftNumber || editingDraftId}
                    </span>
                    {loadedBookingId ? ` · ${loadedBookingId}` : ""} — Save draft or
                    Create &amp; collect when ready.
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-[#8B6914]">
                      {loadedBookingId}
                    </span>
                    {loadedReservationId ? " · linked to reservation" : ""} — review
                    all fields, then collect payment.
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  clearManualForm();
                  setPendingCard(null);
                  setMessage("Form cleared");
                }}
                className="text-[12px] font-semibold text-[#8B6914] hover:underline whitespace-nowrap shrink-0"
              >
                Clear form
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px] gap-6 items-start">
            <div className="space-y-6 min-w-0">
                  {/* Customer */}
                  <div className={`${cardClass} p-4 sm:p-5 space-y-3.5`}>
                    <div className="flex items-center gap-2.5">
                      <div className={stepBadgeClass}>1</div>
                      <div className="min-w-0 flex-1">
                        <p className={sectionEyebrow}>Guest</p>
                        <h3 className="text-[15px] font-bold text-[#0f172a] tracking-tight">
                          Customer
                        </h3>
                      </div>
                    </div>
                    <div className="space-y-3">
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <label className={labelClass}>
                            Full name <span className="text-[#b8893c]">*</span>
                          </label>
                          <input
                            value={standalone.customerName}
                            onChange={(e) =>
                              setStandalone((s) => ({
                                ...s,
                                customerName: e.target.value,
                              }))
                            }
                            placeholder="Guest name"
                            className={fieldClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Phone</label>
                          <input
                            value={standalone.customerPhone}
                            onChange={(e) =>
                              setStandalone((s) => ({
                                ...s,
                                customerPhone: e.target.value,
                              }))
                            }
                            placeholder="(416) 000-0000"
                            className={fieldClass}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className={labelClass + " !mb-0"}>
                            Email <span className="text-[#b8893c]">*</span>
                          </label>
                          {standalone.customerEmails.length < 5 && (
                            <button
                              type="button"
                              onClick={() =>
                                setStandalone((s) => ({
                                  ...s,
                                  customerEmails: [...s.customerEmails, ""],
                                }))
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#b8893c] hover:underline"
                            >
                              <Plus className="w-3 h-3" />
                              Add email
                            </button>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          {standalone.customerEmails.map((value, idx) => (
                            <div key={idx} className="flex gap-2 items-center">
                              <input
                                type="email"
                                autoComplete={idx === 0 ? "email" : "off"}
                                value={value}
                                onChange={(e) => {
                                  const next = e.target.value;
                                  setStandalone((s) => ({
                                    ...s,
                                    customerEmails: s.customerEmails.map((em, i) =>
                                      i === idx ? next : em
                                    ),
                                  }));
                                }}
                                placeholder={
                                  idx === 0
                                    ? "guest@email.com"
                                    : "assistant@email.com"
                                }
                                className={fieldClass}
                              />
                              {standalone.customerEmails.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setStandalone((s) => ({
                                      ...s,
                                      customerEmails: s.customerEmails.filter(
                                        (_, i) => i !== idx
                                      ),
                                    }))
                                  }
                                  className="text-[11px] font-semibold text-rose-700 shrink-0"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="rounded-[12px] border border-[#ece7dc] bg-[#faf8f4] p-3 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <Users className="w-3.5 h-3.5 text-[#b8893c] shrink-0" />
                          <p className="text-[12px] font-semibold text-[#0f172a]">
                            Pickup guest
                          </p>
                          <span className="text-[11px] text-[#94a3b8] truncate">
                            if different from payer
                          </span>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className={labelClass}>Pickup name</label>
                            <input
                              value={standalone.pickupName}
                              onChange={(e) =>
                                setStandalone((s) => ({
                                  ...s,
                                  pickupName: e.target.value,
                                }))
                              }
                              placeholder="Passenger at pickup"
                              className={fieldClass}
                              autoComplete="off"
                            />
                          </div>
                          <div>
                            <label className={labelClass}>Pickup phone</label>
                            <input
                              value={standalone.pickupPhone}
                              onChange={(e) =>
                                setStandalone((s) => ({
                                  ...s,
                                  pickupPhone: e.target.value,
                                }))
                              }
                              placeholder="(416) 000-0000"
                              className={fieldClass}
                              autoComplete="off"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Trip */}
                  <div className={`${cardClass} p-4 sm:p-5 space-y-3.5`}>
                    <div className="flex items-center gap-2.5">
                      <div className={stepBadgeClass}>2</div>
                      <div className="min-w-0 flex-1">
                        <p className={sectionEyebrow}>Trip</p>
                        <h3 className="text-[15px] font-bold text-[#0f172a] tracking-tight">
                          Ride details
                        </h3>
                      </div>
                    </div>
                    <div className="space-y-3.5">
                      <div
                        className="grid grid-cols-3 gap-1 p-1 rounded-[14px] bg-[#f1efe9] border border-[#ece7dc]"
                        role="tablist"
                        aria-label="Service type"
                      >
                        {MANUAL_SERVICE_TYPES.map((t) => {
                          const active = standalone.serviceType === t.value;
                          const Icon =
                            t.label === "Hourly"
                              ? Clock
                              : t.label === "Parcel"
                                ? Package
                                : Route;
                          return (
                            <button
                              key={t.value}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => {
                                setFareManual(false);
                                setStandalone((s) => ({
                                  ...s,
                                  serviceType: t.value,
                                }));
                              }}
                              className={`min-h-9 px-2 py-2 rounded-[8px] text-[12px] font-semibold tracking-wide transition-all inline-flex items-center justify-center gap-1.5 ${
                                active
                                  ? "bg-[#0f172a] text-white shadow-sm"
                                  : "text-[#64748b] hover:text-[#0f172a]"
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              {t.label}
                            </button>
                          );
                        })}
                      </div>
                      {!MANUAL_SERVICE_TYPES.some(
                        (t) => t.value === standalone.serviceType
                      ) && standalone.serviceType ? (
                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-1.5">
                          Loaded service:{" "}
                          <strong>{standalone.serviceType}</strong> — pick Distance /
                          Hourly / Parcel above if you need to change it.
                        </p>
                      ) : null}

                      {/* Route timeline: Pickup → Stops → Drop-off */}
                      <div className="rounded-[16px] border border-[#ece7dc] bg-[#fafbfc] p-4 space-y-0">
                        <div className="flex gap-3">
                          <div className="flex flex-col items-center pt-3 w-5 shrink-0">
                            <span className="size-4 rounded-full bg-[#22c55e] ring-4 ring-[#22c55e]/15" />
                            {!isHourly ? (
                              <span className="w-0.5 flex-1 min-h-[28px] bg-[#e2e8f0] my-1" />
                            ) : null}
                          </div>
                          <div className="flex-1 pb-3 min-w-0">
                            <label className={goldLabelClass}>Pickup</label>
                            <PlacesAutocomplete
                              value={standalone.pickupLocation}
                              onChange={(val) => {
                                setFareManual(false);
                                setStandalone((s) => ({
                                  ...s,
                                  pickupLocation: val,
                                }));
                              }}
                              placeholder="Pickup address"
                              className={fieldClass}
                            />
                          </div>
                        </div>
                        {!isHourly && (
                          <div className="flex gap-3">
                            <div className="flex flex-col items-center w-5 shrink-0">
                              <span className="size-2.5 rounded-full bg-[#94a3b8]" />
                              <span className="w-0.5 flex-1 min-h-[28px] bg-[#e2e8f0] my-1" />
                            </div>
                            <div className="flex-1 pb-3 min-w-0 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <label className={`${labelClass} !mb-0`}>Stops</label>
                                <button
                                  type="button"
                                  disabled={stopRows.length >= MAX_MANUAL_STOPS}
                                  onClick={() => {
                                    if (stopRows.length >= MAX_MANUAL_STOPS) return;
                                    syncStops([...stopRows, ""]);
                                  }}
                                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#b8893c] hover:underline disabled:opacity-40"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Add stop
                                </button>
                              </div>
                              {stopRows.length === 0 ? (
                                <p className="text-[12px] text-[#94a3b8]">
                                  No stops — tap Add stop for Google address suggestions.
                                </p>
                              ) : (
                                stopRows.map((stop, index) => (
                                  <div key={`stop-${index}`} className="space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[11px] font-semibold text-[#64748b]">
                                        Stop {index + 1}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          syncStops(
                                            stopRows.filter((_, i) => i !== index)
                                          )
                                        }
                                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline"
                                      >
                                        <X className="w-3 h-3" />
                                        Remove
                                      </button>
                                    </div>
                                    <PlacesAutocomplete
                                      value={stop}
                                      onChange={(val) => {
                                        const next = [...stopRows];
                                        next[index] = val;
                                        syncStops(next);
                                      }}
                                      placeholder={`Stop ${index + 1} address`}
                                      className={fieldClass}
                                    />
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        )}
                        {!isHourly && (
                          <div className="flex gap-3">
                            <div className="flex flex-col items-center pt-3 w-5 shrink-0">
                              <span className="size-4 rounded-full bg-[#c59a4e] ring-4 ring-[#c59a4e]/15" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <label className={goldLabelClass}>Drop-off</label>
                              <PlacesAutocomplete
                                value={standalone.dropoffLocation}
                                onChange={(val) => {
                                  setFareManual(false);
                                  setStandalone((s) => ({
                                    ...s,
                                    dropoffLocation: val,
                                  }));
                                }}
                                placeholder="Drop-off address"
                                className={fieldClass}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="rounded-[16px] border border-[#ece7dc] bg-[#faf8f4] p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div className="size-9 rounded-[10px] bg-white border border-[#ece7dc] flex items-center justify-center shrink-0">
                              <Gift className="w-[18px] h-[18px] text-[#b8893c]" />
                            </div>
                            <div>
                              <p className="text-[14px] font-semibold text-[#0f172a]">
                                Extra items
                              </p>
                              <p className="text-[12px] text-[#64748b]">
                                Add-ons the guest requested (water, flowers, etc.) —
                                added to the invoice
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={extraItems.length >= 15}
                            onClick={() =>
                              applyExtraItems([...extraItems, emptyManualLine()])
                            }
                            className="shrink-0 inline-flex items-center gap-1 text-[12px] font-semibold text-[#b8893c] hover:underline disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add item
                          </button>
                        </div>
                        {extraItems.length === 0 ? (
                          <p className="text-[13px] text-[#94a3b8] rounded-[10px] bg-white/70 border border-[#ece7dc] px-3.5 py-2.5">
                            No extras yet — tap Add item if the customer ordered
                            something extra.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {extraItems.map((item, idx) => (
                              <div
                                key={`extra-${idx}`}
                                className="grid grid-cols-[1fr_7.5rem_auto] gap-2 items-center"
                              >
                                <input
                                  value={item.label}
                                  onChange={(e) => {
                                    const label = e.target.value;
                                    applyExtraItems(
                                      extraItems.map((row, i) =>
                                        i === idx ? { ...row, label } : row
                                      )
                                    );
                                  }}
                                  placeholder="Item name (e.g. Bottled water)"
                                  className={fieldClass}
                                  autoComplete="off"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={item.amount}
                                  onChange={(e) => {
                                    const amount = e.target.value;
                                    applyExtraItems(
                                      extraItems.map((row, i) =>
                                        i === idx ? { ...row, amount } : row
                                      )
                                    );
                                  }}
                                  placeholder="0.00"
                                  className={`${fieldClass} tabular-nums text-right`}
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyExtraItems(
                                      extraItems.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="text-xs font-semibold text-rose-700 hover:underline px-1 shrink-0"
                                >
                                  Remove
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-3 pt-1">
                        <p className="text-[10.5px] font-bold tracking-[0.12em] uppercase text-[#94a3b8] shrink-0">
                          Schedule &amp; vehicle
                        </p>
                        <span className="h-px flex-1 bg-[#ece7dc]" />
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div>
                          <label className={labelClass}>Pick-up date &amp; time</label>
                          <div className="relative reservation-datepicker">
                            <DatePicker
                              selected={pickupDateTime}
                              onChange={(date: Date | null) => {
                                if (!date) return;
                                setPickupDateTime(date);
                                setStandalone((s) => ({
                                  ...s,
                                  ...formatServiceFields(date),
                                }));
                              }}
                              onChangeRaw={(e) => {
                                const raw = (e?.target as HTMLInputElement | undefined)
                                  ?.value;
                                if (!raw?.trim()) {
                                  setPickupDateTime(null);
                                  setStandalone((s) => ({
                                    ...s,
                                    serviceDate: "",
                                    serviceTime: "",
                                  }));
                                }
                              }}
                              customInput={
                                <BillingDateTimeInput
                                  className={fieldClass + " pr-9"}
                                  onBlur={(e) => {
                                    const parsed = parseLooseDateTime(e.target.value);
                                    if (!parsed) return;
                                    setPickupDateTime(parsed);
                                    setStandalone((s) => ({
                                      ...s,
                                      ...formatServiceFields(parsed),
                                    }));
                                  }}
                                />
                              }
                              showTimeSelect
                              timeIntervals={15}
                              timeCaption="Time"
                              dateFormat={[
                                "MMM d, yyyy  h:mm aa",
                                "MMM d, yyyy h:mm aa",
                                "MM/dd/yyyy h:mm aa",
                                "dd/MM/yyyy h:mm aa",
                                "yyyy-MM-dd h:mm aa",
                                "yyyy-MM-dd HH:mm",
                              ]}
                              timeFormat="h:mm aa"
                              minTime={new Date(new Date().setHours(0, 0, 0, 0))}
                              maxTime={new Date(new Date().setHours(23, 45, 0, 0))}
                              placeholderText="Type or select date & time"
                              withPortal
                            />
                            <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
                              <Clock
                                className="w-3.5 h-3.5 text-[#94a3b8]"
                                strokeWidth={1.75}
                              />
                            </div>
                          </div>
                        </div>
                        <div>
                          <label className={`${labelClass} inline-flex items-center gap-1.5`}>
                            <Car className="w-3.5 h-3.5 text-[#94a3b8]" />
                            Vehicle
                          </label>
                          {/* No icon inside native <select> — macOS ignores left padding and overlaps text */}
                          <select
                            value={vehicleId || selectedFleetVehicle?.id || ""}
                            onChange={(e) => {
                              const id = e.target.value;
                              const v = findFleetVehicle(fleetVehicles, id);
                              setVehicleId(id);
                              setFareManual(false);
                              setStandalone((s) => ({
                                ...s,
                                vehicle: v?.name || v?.dropdownName || "",
                              }));
                            }}
                            className={`${fieldClass} appearance-auto`}
                          >
                            <option value="">Select vehicle…</option>
                            {!selectedFleetVehicle && standalone.vehicle ? (
                              <option value="">
                                {standalone.vehicle} (from booking — pick fleet match)
                              </option>
                            ) : null}
                            {fleetVehicles.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.dropdownName || v.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        {isHourly ? (
                          <div>
                            <label className={labelClass}>Hours</label>
                            <select
                              value={hourlyDuration}
                              onChange={(e) => {
                                setFareManual(false);
                                setHourlyDuration(
                                  Number(e.target.value) || APP_MIN_HOURLY_HOURS
                                );
                              }}
                              className={fieldClass}
                            >
                              {APP_HOURLY_DURATIONS.map((h) => (
                                <option key={h} value={h}>
                                  {h} hour{h === 1 ? "" : "s"}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : null}
                        <div>
                          <label className={labelClass}>Passengers</label>
                          <div className="flex items-center justify-between min-h-10 rounded-[10px] border border-[#e2e8f0] bg-white px-1.5">
                            <button
                              type="button"
                              aria-label="Decrease passengers"
                              onClick={() =>
                                setStandalone((s) => ({
                                  ...s,
                                  passengers: String(
                                    Math.max(1, (Number(s.passengers) || 1) - 1)
                                  ),
                                }))
                              }
                              className="size-8 rounded-[8px] bg-[#f1efe9] flex items-center justify-center text-[#0f172a] hover:bg-[#ece7dc]"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0f172a]">
                              <Users className="w-3.5 h-3.5 text-[#94a3b8]" />
                              {Math.max(1, Number(standalone.passengers) || 1)}
                              <span className="font-medium text-[#64748b]">
                                passenger
                                {Math.max(1, Number(standalone.passengers) || 1) === 1
                                  ? ""
                                  : "s"}
                              </span>
                            </div>
                            <button
                              type="button"
                              aria-label="Increase passengers"
                              onClick={() =>
                                setStandalone((s) => ({
                                  ...s,
                                  passengers: String(
                                    Math.min(20, (Number(s.passengers) || 1) + 1)
                                  ),
                                }))
                              }
                              className="size-8 rounded-[8px] bg-[#f1efe9] flex items-center justify-center text-[#0f172a] hover:bg-[#ece7dc]"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className={labelClass}>Flight number</label>
                          <div className="relative">
                            <Plane className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#94a3b8] pointer-events-none" />
                            <input
                              value={standalone.flightNumber}
                              onChange={(e) =>
                                setStandalone((s) => ({
                                  ...s,
                                  flightNumber: e.target.value,
                                }))
                              }
                              placeholder="e.g. AC123"
                              className={`${fieldClass} pl-10`}
                              autoComplete="off"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <p className="text-[10.5px] font-bold tracking-[0.12em] uppercase text-[#94a3b8] shrink-0">
                          Route metrics
                        </p>
                        <span className="h-px flex-1 bg-[#ece7dc]" />
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div>
                          <label className={labelClass}>
                            Distance{" "}
                            {routeBusy ? (
                              <span className="font-normal text-[#b8893c]">
                                · routing…
                              </span>
                            ) : null}
                          </label>
                          <input
                            value={standalone.distance}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFareManual(false);
                              setDistanceMeters(parseDistanceMeters(val));
                              setStandalone((s) => ({ ...s, distance: val }));
                            }}
                            placeholder="Auto from route, or e.g. 24.5 km"
                            className={fieldClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Duration</label>
                          <input
                            value={standalone.duration}
                            onChange={(e) =>
                              setStandalone((s) => ({
                                ...s,
                                duration: e.target.value,
                              }))
                            }
                            placeholder="Auto from route"
                            className={fieldClass}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <p className="text-[10.5px] font-bold tracking-[0.12em] uppercase text-[#94a3b8] shrink-0">
                          Notes
                        </p>
                        <span className="h-px flex-1 bg-[#ece7dc]" />
                      </div>

                      <div>
                        <label className={labelClass}>Special details</label>
                        <textarea
                          value={standalone.specialRequirements}
                          onChange={(e) =>
                            setStandalone((s) => ({
                              ...s,
                              specialRequirements: e.target.value,
                            }))
                          }
                          placeholder="Notes for driver / billing (optional)"
                          rows={4}
                          className={`${fieldClass} min-h-[7rem] resize-y`}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Summary / charges rail */}
                <aside className="xl:sticky xl:top-20">
                  <div className={`${cardClass} p-4 space-y-3`}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className={sectionEyebrow}>Fare</p>
                        <h3 className="text-[15px] font-bold text-[#0f172a]">
                          Charges
                        </h3>
                        <p className="text-[12px] text-[#64748b] mt-0.5">
                          Same pricing as Custom Reservation
                          {fareManual ? " · manual edit on" : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setFareManual(false);
                            const ok = applyReservationFare();
                            setMessage(
                              ok
                                ? "Fare recalculated from vehicle + route (same as reservation)."
                                : "Need vehicle + distance (or hourly hours) to calculate fare."
                            );
                          }}
                          className={`${goldLabelClass} hover:underline`}
                        >
                          Recalc
                        </button>
                        <button
                          type="button"
                          disabled={extraItems.length >= 15}
                          onClick={() =>
                            applyExtraItems([...extraItems, emptyManualLine()])
                          }
                          className={`${goldLabelClass} hover:underline disabled:opacity-40`}
                        >
                          + Add item
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {manualLines.map((line, idx) => (
                        <div key={idx} className="space-y-1.5">
                          <input
                            value={line.label}
                            onChange={(e) => {
                              const label = e.target.value;
                              syncChargesLines(
                                manualLines.map((row, i) =>
                                  i === idx ? { ...row, label } : row
                                )
                              );
                            }}
                            placeholder="e.g. Ride fare"
                            className={fieldClass}
                          />
                          <div className="flex gap-2 items-center">
                            <input
                              value={line.amount}
                              onChange={(e) => {
                                const amount = e.target.value;
                                syncChargesLines(
                                  manualLines.map((row, i) =>
                                    i === idx ? { ...row, amount } : row
                                  )
                                );
                              }}
                              placeholder="0.00"
                              inputMode="decimal"
                              className={`${fieldClass} tabular-nums text-right`}
                            />
                            <button
                              type="button"
                              disabled={manualLines.length <= 1}
                              onClick={() => {
                                syncChargesLines(
                                  manualLines.filter((_, i) => i !== idx)
                                );
                              }}
                              className="text-xs text-rose-700 font-semibold disabled:opacity-30 shrink-0 px-1"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setTipModalOpen(true)}
                      className="w-full flex items-center justify-between gap-3 rounded-[14px] border border-[#ece7dc] bg-[#f8f7f3] px-3.5 py-3 text-left hover:border-[#c59a4e]/50 transition-colors"
                    >
                      <div className="inline-flex items-center gap-2.5">
                        <span className="size-9 rounded-[10px] bg-[#0f172a] text-[#d9b46c] inline-flex items-center justify-center">
                          <Gift className="w-4 h-4" />
                        </span>
                        <div>
                          <div className="text-[13px] font-semibold text-[#0f172a]">
                            Admin, Fuel &amp; Grat
                          </div>
                          <div className="text-[12px] text-[#64748b]">
                            {gratuityPercent}%
                            {manualGratNum > 0
                              ? ` · $${manualGratNum.toFixed(2)}`
                              : ""}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#94a3b8]" />
                    </button>

                    <div>
                      <label className={labelClass}>Discount (%)</label>
                      <div className="relative">
                        <Percent className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#94a3b8] pointer-events-none" />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          value={standalone.discountPercent}
                          onChange={(e) =>
                            setStandalone((s) => ({
                              ...s,
                              discountPercent: e.target.value,
                            }))
                          }
                          placeholder="e.g. 10"
                          className={`${fieldClass} pl-10`}
                        />
                      </div>
                      <p className="text-[11px] text-[#94a3b8] mt-1">
                        {manualDiscount > 0
                          ? `= -$${manualDiscount.toFixed(2)} CAD before HST`
                          : "Percent of subtotal — subtracted before HST"}
                      </p>
                    </div>

                    <div className="rounded-[16px] bg-[#0f172a] text-white p-4 space-y-2.5">
                      <div className="flex justify-between text-[13px] text-white/70">
                        <span>Subtotal</span>
                        <span className="tabular-nums font-medium text-white">
                          ${manualSubtotal.toFixed(2)}
                        </span>
                      </div>
                      {manualGratNum > 0 ? (
                        <div className="flex justify-between text-[13px] text-white/70">
                          <span>Grat</span>
                          <span className="tabular-nums font-medium text-white">
                            ${manualGratNum.toFixed(2)}
                          </span>
                        </div>
                      ) : null}
                      {manualDiscount > 0 ? (
                        <div className="flex justify-between text-[13px] text-white/70">
                          <span>
                            Discount
                            {manualDiscountPercent > 0
                              ? ` (${manualDiscountPercent}%)`
                              : ""}
                          </span>
                          <span className="tabular-nums font-medium text-[#fca5a5]">
                            -${manualDiscount.toFixed(2)}
                          </span>
                        </div>
                      ) : null}
                      <div className="flex justify-between text-[13px] text-white/70">
                        <span>HST (13%)</span>
                        <span className="tabular-nums font-medium text-white">
                          ${manualHst.toFixed(2)}
                        </span>
                      </div>
                      <div className="border-t border-white/15 pt-2.5 flex justify-between items-baseline">
                        <span className="text-[13px] font-semibold text-[#d9b46c]">
                          Total Due
                        </span>
                        <span className="tabular-nums text-[20px] font-bold text-[#d9b46c]">
                          ${manualTotal.toFixed(2)}{" "}
                          <span className="text-[12px] font-semibold">CAD</span>
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className={labelClass}>Payment method</label>
                      <select
                        value={standalone.paymentMethodLabel}
                        onChange={(e) => {
                          const v = e.target.value;
                          const card = /^credit\s*card$/i.test(v);
                          setStandalone((s) => ({
                            ...s,
                            paymentMethodLabel: v,
                            alreadyPaid: card ? false : s.alreadyPaid || true,
                          }));
                        }}
                        className={fieldClass}
                      >
                        {MANUAL_PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      {!isCardCollect && (
                        <label className="inline-flex items-center gap-2 text-sm text-[#0f172a]">
                          <input
                            type="checkbox"
                            checked={standalone.alreadyPaid}
                            onChange={(e) =>
                              setStandalone((s) => ({
                                ...s,
                                alreadyPaid: e.target.checked,
                              }))
                            }
                            className="rounded border-[#cbd5e1]"
                          />
                          Already paid
                        </label>
                      )}
                    </div>

                    <div className="space-y-2.5 pt-1">
                      <button
                        type="button"
                        disabled={
                          busyId === "issue_standalone" ||
                          busyId === "save_draft" ||
                          Boolean(pendingCard)
                        }
                        onClick={() => void issueStandalone()}
                        className={`${goldBtnClass} w-full`}
                      >
                        {busyId === "issue_standalone"
                          ? "Creating…"
                          : isCardCollect
                            ? editingDraftId
                              ? "Issue & collect"
                              : "Create & collect payment"
                            : "Create invoice"}
                      </button>
                      <button
                        type="button"
                        disabled={
                          busyId === "save_draft" ||
                          busyId === "issue_standalone" ||
                          Boolean(pendingCard)
                        }
                        onClick={() => void saveDraft()}
                        className={`${secondaryBtnClass} w-full`}
                      >
                        {busyId === "save_draft"
                          ? "Saving…"
                          : editingDraftId
                            ? "Update draft"
                            : "Save as Draft"}
                      </button>
                      <p className="text-[11px] text-[#64748b] text-center leading-snug">
                        {isCardCollect
                          ? "Draft = no email. Collect = the paid invoice is emailed after Stripe succeeds."
                          : "Draft = no email. Issue sends invoice email (if already paid)."}
                      </p>
                    </div>
                  </div>
                </aside>
          </div>
        </section>

        {pendingCard && (
          <section className="rounded-2xl border border-[#C9A063]/40 bg-[#C9A063]/5 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-gray-900">
                  Collect payment · {pendingCard.invoiceNumber}
                </p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {pendingCard.bookingId} · ${pendingCard.total.toFixed(2)} CAD — the paid invoice is emailed after payment
                </p>
              </div>
              <button
                type="button"
                className="text-xs font-semibold text-gray-600 hover:underline"
                onClick={() => setPendingCard(null)}
              >
                Dismiss
              </button>
            </div>

            <div className="space-y-2">
              <label className={labelClass}>Payment link (WhatsApp / email)</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  readOnly
                  value={pendingCard.paymentUrl}
                  className={`${fieldClass} font-mono text-xs`}
                />
                <button
                  type="button"
                  onClick={() => void copyPaymentLink()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-gray-200 bg-white hover:bg-gray-50"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </button>
                <button
                  type="button"
                  disabled={busyId === pendingCard.invoiceId}
                  onClick={() => void emailPaymentLink()}
                  className="shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#C9A063] text-white hover:bg-[#B8935A] disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  Email to client
                </button>
                <a
                  href={pendingCard.paymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-gray-200 bg-white hover:bg-gray-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open
                </a>
              </div>
            </div>

            <div className="pt-2 border-t border-[#C9A063]/20">
              <p className="text-xs text-gray-600 mb-3">
                Or enter the card here (phone / WhatsApp) — Stripe secure form
              </p>
              <AdminInvoiceCardPay
                clientSecret={pendingCard.clientSecret}
                onSuccess={(pi) => void onCardPaid(pi)}
                onError={(err) => setMessage(err)}
              />
            </div>
          </section>
        )}

        {/* Search + table */}
        <section className="rounded-2xl border border-gray-200 bg-white overflow-hidden">
          <div className="p-4 border-b border-gray-100 space-y-3">
            <div className="flex flex-col lg:flex-row gap-2 lg:items-end lg:justify-between">
              <div className="flex flex-col sm:flex-row flex-wrap gap-2 sm:items-end flex-1">
                <div className="w-full sm:max-w-xs">
                  <label className={labelClass}>Search</label>
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Booking, invoice #, email…"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className={labelClass}>From date</label>
                  <input
                    type="date"
                    value={dateFrom}
                    max={dateTo || undefined}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="rounded-lg border border-gray-200 px-3 py-2 text-sm min-h-[40px]"
                  />
                </div>
                <div>
                  <label className={labelClass}>To date</label>
                  <input
                    type="date"
                    value={dateTo}
                    min={dateFrom || undefined}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="rounded-lg border border-gray-200 px-3 py-2 text-sm min-h-[40px]"
                  />
                </div>
                {(dateFrom || dateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDateFrom("");
                      setDateTo("");
                    }}
                    className="text-xs font-semibold text-gray-600 hover:underline px-1 py-2"
                  >
                    Clear dates
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => void postAction({ action: "process_jobs" })}
                className="text-xs font-semibold text-[#8B6914] hover:underline shrink-0"
              >
                Process pending jobs now
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-gray-600">
              <span>
                Showing{" "}
                <span className="font-semibold text-gray-900">
                  {invoices.length}
                </span>
                {matchedCount > invoices.length || listTruncated ? (
                  <>
                    {" "}
                    of{" "}
                    <span className="font-semibold text-gray-900">
                      {matchedCount}
                    </span>
                  </>
                ) : null}{" "}
                invoice{matchedCount === 1 ? "" : "s"}
                {dateFrom || dateTo ? (
                  <>
                    {" "}
                    ·{" "}
                    <span className="font-medium text-[#8B6914]">
                      {(() => {
                        let from = dateFrom;
                        let to = dateTo;
                        if (from && !to) to = from;
                        if (to && !from) from = to;
                        if (from && to && from > to) {
                          const tmp = from;
                          from = to;
                          to = tmp;
                        }
                        if (from && to && from === to) return from;
                        return [from || "…", to || "…"].join(" → ");
                      })()}
                    </span>
                    <span className="text-gray-400"> (Toronto)</span>
                  </>
                ) : null}
              </span>
              {listTruncated ? (
                <span className="text-amber-800">
                  {dateFrom || dateTo
                    ? "List capped — narrow the date range to see every invoice."
                    : "Showing latest only — pick a date (or range) for a full count."}
                </span>
              ) : null}
            </div>
          </div>

          <div className="w-full">
            <table className="w-full table-fixed text-sm">
              <thead className="bg-gray-50 text-left text-[11px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-3 py-3 w-[17%]">Invoice</th>
                  <th className="px-3 py-3 w-[12%]">Date</th>
                  <th className="px-3 py-3 w-[17%]">Customer</th>
                  <th className="px-3 py-3 w-[9%]">Total</th>
                  <th className="px-3 py-3 w-[9%]">Status</th>
                  <th className="px-3 py-3 w-[13%]">Sync</th>
                  <th className="px-3 py-3 w-[14%]">Actions</th>
                  <th className="px-2 py-3 w-[9%] border-l border-gray-200 text-center">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                      Loading…
                    </td>
                  </tr>
                ) : invoices.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                      No invoices yet
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-gray-50/80 align-top">
                      <td className="px-3 py-3">
                        <div className="font-semibold text-gray-900 flex items-center gap-1.5 flex-wrap break-words">
                          <span className="text-[13px] whitespace-nowrap">{inv.invoiceNumber}</span>
                          {(inv.isDraft ||
                            String(inv.status || "").toUpperCase() === "DRAFT") && (
                            <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide bg-amber-50 text-amber-900 ring-1 ring-amber-200">
                              DRAFT
                            </span>
                          )}
                          {(inv.source || "").toUpperCase() === "MANUAL" && (
                            <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide bg-slate-100 text-slate-700 ring-1 ring-slate-200">
                              MANUAL
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-gray-500 break-all mt-0.5">
                          {inv.bookingId}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {(() => {
                          const { date, time } = formatInvoiceCreatedAt(
                            inv.createdAt
                          );
                          return (
                            <>
                              <div className="text-[13px] text-gray-900 font-medium tabular-nums leading-snug whitespace-nowrap">
                                {date}
                              </div>
                              {time ? (
                                <div className="text-xs text-gray-500 tabular-nums">
                                  {time}
                                </div>
                              ) : null}
                            </>
                          );
                        })()}
                      </td>
                      <td className="px-3 py-3">
                        <div
                          className="text-gray-900 font-medium truncate"
                          title={inv.customerName}
                        >
                          {inv.customerName}
                        </div>
                        <div
                          className="text-xs text-gray-500 truncate"
                          title={inv.customerEmail}
                        >
                          {inv.customerEmail}
                        </div>
                        {(() => {
                          const pickup = String(inv.pickupName || "").trim();
                          const phone = String(
                            inv.pickupPhone || inv.customerPhone || ""
                          ).trim();
                          if (!pickup && !phone) return null;
                          return (
                            <div className="mt-1.5 pt-1.5 border-t border-gray-100 space-y-0.5">
                              {pickup ? (
                                <div
                                  className="text-[11px] text-gray-700 truncate"
                                  title={pickup}
                                >
                                  <span className="text-gray-400 font-medium">
                                    Pickup
                                  </span>{" "}
                                  <span className="font-medium">{pickup}</span>
                                </div>
                              ) : null}
                              {phone ? (
                                <div
                                  className="text-[11px] text-gray-600 truncate tabular-nums"
                                  title={phone}
                                >
                                  <span className="text-gray-400 font-medium">
                                    Phone
                                  </span>{" "}
                                  {phone}
                                </div>
                              ) : null}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-3 py-3 tabular-nums font-semibold text-gray-900">
                        ${Number(inv.total).toFixed(2)}
                      </td>
                      <td className="px-3 py-3">{paymentStatusBadge(inv)}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-1 items-start">
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] font-semibold text-gray-400 w-6">
                              Em
                            </span>
                            {inv.isDraft ||
                            String(inv.status || "").toUpperCase() === "DRAFT"
                              ? badge("DRAFT")
                              : badge(inv.emailStatus)}
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] font-semibold text-gray-400 w-6">
                              QB
                            </span>
                            {badge(inv.qbSyncStatus)}
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] font-semibold text-gray-400 w-6">
                              DB
                            </span>
                            {badge(inv.dropboxSyncStatus)}
                          </div>
                          <div
                            className="flex items-start gap-1"
                            title={
                              inv.firstViewedAt && inv.lastViewedAt
                                ? `First viewed ${new Date(inv.firstViewedAt).toLocaleString()} · Last viewed ${new Date(inv.lastViewedAt).toLocaleString()}`
                                : inv.emailOpenedAt
                                  ? `Email first opened ${new Date(inv.emailOpenedAt).toLocaleString()}. Some mail apps open emails automatically.`
                                  : "No open has been detected for the invoice email"
                            }
                          >
                            <span className="text-[10px] font-semibold text-gray-400 w-6 leading-[19px]">
                              View
                            </span>
                            {(() => {
                              const clicks = inv.viewCount > 0 ? inv.lastViewedAt : null;
                              const seenAt = clicks || inv.emailOpenedAt;
                              return (
                                <div className="flex flex-col items-center gap-0.5">
                                  <span
                                    className={`inline-flex justify-center min-w-[68px] whitespace-nowrap px-1.5 py-0.5 rounded-md text-[10px] font-semibold ring-1 ${
                                      seenAt
                                        ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                                        : "bg-slate-50 text-slate-500 ring-slate-200"
                                    }`}
                                  >
                                    {clicks ? `VIEWED ${inv.viewCount}×` : seenAt ? "VIEWED" : "UNVIEWED"}
                                  </span>
                                  {seenAt ? (
                                    <span className="text-[10px] tabular-nums whitespace-nowrap text-gray-500">
                                      {new Date(seenAt).toLocaleDateString("en-CA")}
                                    </span>
                                  ) : null}
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-1.5 w-full max-w-[112px] whitespace-nowrap">
                          <a
                            href={`/api/admin/billing/invoices/${encodeURIComponent(inv.id)}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-semibold bg-[#C9A063]/15 text-[#8B6914] ring-1 ring-[#C9A063]/35 hover:bg-[#C9A063]/25"
                          >
                            <FileText className="w-3 h-3" />
                            PDF
                          </a>
                          {inv.isDraft ||
                          String(inv.status || "").toUpperCase() === "DRAFT" ? (
                            <button
                              type="button"
                              disabled={
                                busyId === `load_invoice_${inv.id}` ||
                                Boolean(pendingCard)
                              }
                              onClick={() => void loadInvoiceIntoForm(inv.id)}
                              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-semibold bg-white text-gray-800 ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-40"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                          ) : inv.paymentHeld ? (
                            <button
                              type="button"
                              disabled={busyId === inv.id || Boolean(pendingCard)}
                              onClick={() =>
                                void beginPaymentCollect({
                                  invoiceId: inv.id,
                                  invoiceNumber: inv.invoiceNumber,
                                  bookingId: inv.bookingId,
                                  total: Number(inv.total),
                                })
                              }
                              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100 disabled:opacity-40"
                            >
                              Collect
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === inv.id}
                              onClick={() => resendInvoice(inv)}
                              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-semibold bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-40"
                            >
                              <Send className="w-3 h-3" />
                              Resend
                            </button>
                          )}
                          {inv.kind === "STANDARD" && (
                            <button
                              type="button"
                              disabled={
                                busyId === `dup_${inv.id}` ||
                                busyId === `load_invoice_${inv.id}` ||
                                Boolean(pendingCard)
                              }
                              onClick={() => void duplicateInvoice(inv.id)}
                              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-semibold bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-40"
                            >
                              <CopyPlus className="w-3 h-3" />
                              Duplicate
                            </button>
                          )}
                          {inv.emailStatus === "FAILED" &&
                            !inv.paymentHeld &&
                            !inv.isDraft &&
                            String(inv.status || "").toUpperCase() !== "DRAFT" && (
                              <button
                                type="button"
                                onClick={() =>
                                  void postAction({
                                    action: "retry",
                                    invoiceId: inv.id,
                                    type: "EMAIL",
                                  })
                                }
                                className="inline-flex items-center justify-center px-2 py-1.5 rounded-md text-xs font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
                              >
                                Retry email
                              </button>
                            )}
                          {inv.qbSyncStatus === "FAILED" && (
                            <button
                              type="button"
                              onClick={() =>
                                void postAction({
                                  action: "retry",
                                  invoiceId: inv.id,
                                  type: "QBO_SYNC",
                                })
                              }
                              className="inline-flex items-center justify-center px-2 py-1.5 rounded-md text-xs font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
                            >
                              Retry QB
                            </button>
                          )}
                          {inv.dropboxSyncStatus === "FAILED" && (
                            <button
                              type="button"
                              onClick={() =>
                                void postAction({
                                  action: "retry",
                                  invoiceId: inv.id,
                                  type: "DROPBOX_SYNC",
                                })
                              }
                              className="inline-flex items-center justify-center px-2 py-1.5 rounded-md text-xs font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
                            >
                              Retry Dropbox
                            </button>
                          )}
                        </div>
                      </td>
                      {/* Own column, away from everyday actions, to prevent accidental deletion. */}
                      <td className="px-2 py-3 border-l border-gray-100 text-center">
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => {
                            if (
                              !confirm(
                                `Delete invoice ${inv.invoiceNumber}?\n\nThis permanently removes it from Billing. This cannot be undone.`
                              )
                            ) {
                              return;
                            }
                            void postAction({
                              action: "delete_invoice",
                              invoiceId: inv.id,
                            });
                          }}
                          className="inline-flex shrink-0 items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50 disabled:opacity-40"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      </div>

      {tipModalOpen ? (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center">
          <button
            type="button"
            className="absolute inset-0 bg-black/45"
            aria-label="Close"
            onClick={() => setTipModalOpen(false)}
          />
          <div className="relative z-[81] w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl px-5 pt-3 pb-6 shadow-xl">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-300 sm:hidden" />
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-[22px] font-bold text-gray-900">
                Admin, Fuel &amp; Grat
              </h3>
              <button
                type="button"
                onClick={() => setTipModalOpen(false)}
                className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13px] text-gray-500 mb-4">
              Administration Fuel and Gratuity. You can increase it to 20% or 25%.
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              {APP_GRATUITY_PERCENTS.map((pct) => {
                const selected = gratuityPercent === pct;
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => applyGratuityPercent(pct)}
                    className={`min-h-[72px] rounded-2xl border-2 text-[22px] font-bold ${
                      selected
                        ? "bg-gray-900 border-gray-900 text-white"
                        : "bg-[#f8fafc] border-gray-200 text-gray-900"
                    }`}
                  >
                    {pct}%
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </GoogleMapsProvider>
  );
}
