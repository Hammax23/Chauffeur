"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import {
  formatAuthPhoneDisplay,
  formatAuthPhoneE164,
  isAuthPhoneReady,
  normalizeE164,
  validateAuthPhone,
} from "@/lib/phone-us-ca";
import { ACCOUNT_LINKS } from "./AccountMenu";
import AddCardForm from "./AddCardForm";
import {
  customerFetch,
  updateSessionCustomer,
  uploadPassengerPhoto,
  useSession,
} from "./api";
import { CodeInput, ErrorText, Resend, useCountdown } from "./ui";
import {
  paymentStatusLabel,
  printReservationInvoice,
} from "@/lib/reservation-invoice";

/** Keep in sync with `MAX_SAVED_CARDS` in off-session-charge.ts */
const MAX_SAVED_CARDS = 5;
const PHONE_OTP_LENGTH = 6;
const PHONE_RESEND_SECONDS = 30;

export type Section = (typeof ACCOUNT_LINKS)[number]["section"];

type Ride = {
  id: string;
  bookingId: string;
  status: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  serviceDate: string;
  serviceTime: string;
  serviceType: string;
  vehicle: string;
  pickupLocation: string;
  dropoffLocation: string;
  stops?: string | null;
  rideFare?: number | string | null;
  subtotal: number | string;
  hst: number | string;
  gratuity: number | string;
  total: number | string;
  paymentStatus: string;
  waitChargeAmount?: number | string | null;
};

const CARD = "rounded-2xl border border-[#E5E0D5] bg-white p-5 sm:p-6";
const PRIMARY = "inline-flex min-h-11 items-center justify-center px-6 text-sm gap-2 rounded-full bg-[#1C1C1E] font-bold text-white transition-colors hover:bg-black disabled:cursor-not-allowed disabled:opacity-50";
const SECONDARY = "inline-flex min-h-11 items-center justify-center px-5 text-sm rounded-full border border-[#1C1C1E]/25 bg-white font-bold text-[#1C1C1E] transition-colors hover:border-[#1C1C1E] disabled:opacity-50";
const INPUT = "h-12 w-full rounded-xl border border-[#DDD8CE] bg-white px-4 text-base outline-none focus:border-[#C9A063] focus:ring-2 focus:ring-[#C9A063]/30 disabled:bg-[#F5F1E8] disabled:text-[#6B6660]";

const money = (v: number | string) => new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(Number(v) || 0);
const words = (v: string) => v.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

/** Loads a list once, with retry. */
function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    const res = await customerFetch<T>(path);
    if (res.success) setData(res);
    else setError(res.error || "Unable to load.");
  }, [path]);
  useEffect(() => void load(), [load]);
  return { data, error, reload: load };
}

function Waiting({ error, retry }: { error: string; retry: () => void }) {
  if (!error) return <div className={`${CARD} h-32 animate-pulse`} aria-label="Loading" />;
  return (
    <div className={CARD} role="alert">
      <p className="text-sm text-[#B3261E]">{error}</p>
      <button type="button" onClick={retry} className={`${SECONDARY} mt-4`}>
        Try again
      </button>
    </div>
  );
}

function Empty({ title, text, book }: { title: string; text: string; book?: boolean }) {
  return (
    <div className={`${CARD} py-10 text-center`}>
      <p className="text-lg font-bold">{title}</p>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#6B6660]">{text}</p>
      {book && (
        <Link href="/reservation" className={`${PRIMARY} mt-5`}>
          Book a ride
        </Link>
      )}
    </div>
  );
}

function Route({ ride }: { ride: Ride }) {
  return (
    <dl className="mt-3 space-y-1.5 text-sm">
      {[
        ["From", ride.pickupLocation],
        ["To", ride.dropoffLocation],
      ].map(([k, v]) => (
        <div key={k} className="flex gap-3">
          <dt className="w-10 shrink-0 text-[#6B6660]">{k}</dt>
          <dd>{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

function Rides() {
  const { data, error, reload } = useLoad<{ reservations: Ride[] }>("reservations");
  const [past, setPast] = useState(false);
  if (!data) return <Waiting error={error} retry={reload} />;
  const finished = (r: Ride) => ["DONE", "CANCELLED", "CANCELED"].includes(r.status);
  const rides = data.reservations.filter((r) => finished(r) === past);
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {["Upcoming", "Past"].map((label, i) => (
          <button
            key={label}
            type="button"
            aria-pressed={past === !!i}
            onClick={() => setPast(!!i)}
            className={`min-h-10 rounded-full px-5 text-sm font-semibold ${past === !!i ? "bg-[#1C1C1E] text-white" : "border border-[#E5E0D5] bg-white"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {!rides.length && (
        <Empty
          title={past ? "No past rides yet" : "No upcoming rides"}
          text="Rides booked on the website or in the SARJ app with this account appear here."
          book={!past}
        />
      )}
      {rides.map((r) => (
        <article key={r.id} className={CARD}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">
                {r.serviceDate} · {r.serviceTime}
              </h2>
              <p className="text-[13px] text-[#6B6660]">
                {r.vehicle} · {words(r.serviceType)} · {r.bookingId}
              </p>
            </div>
            <span className="rounded-full bg-[#F5F1E8] px-3 py-1 text-xs font-bold text-[#8B6914]">{words(r.status)}</span>
          </div>
          <Route ride={r} />
          <p className="mt-3 text-right text-base font-bold">{money(r.total)}</p>
        </article>
      ))}
      {!past && rides.length > 0 && (
        <p className="text-[13px] text-[#6B6660]">
          To change or cancel a ride, call{" "}
          <a href="tel:+14168935779" className="font-semibold text-[#8B6914] underline">
            +1 416-893-5779
          </a>
          .
        </p>
      )}
    </div>
  );
}

const RECEIPTS_PAGE_SIZE = 20;

function Receipts() {
  const [items, setItems] = useState<Ride[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [printError, setPrintError] = useState("");

  const loadPage = useCallback(async (nextPage: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else {
      setLoading(true);
      setError("");
    }
    const res = await customerFetch<{
      reservations: Ride[];
      pagination?: { page: number; limit: number; total: number; hasMore: boolean };
    }>(`reservations?scope=history&status=DONE&page=${nextPage}&limit=${RECEIPTS_PAGE_SIZE}`);
    if (!res.success) {
      setError(res.error || "Unable to load receipts.");
      setLoading(false);
      setLoadingMore(false);
      return;
    }
    const list = res.reservations || [];
    setItems((prev) => (append ? [...prev, ...list] : list));
    setPage(nextPage);
    setHasMore(!!res.pagination?.hasMore);
    setTotal(res.pagination?.total ?? list.length);
    setLoading(false);
    setLoadingMore(false);
  }, []);

  useEffect(() => {
    void loadPage(1, false);
  }, [loadPage]);

  if (loading && !items.length) {
    return <Waiting error={error} retry={() => void loadPage(1, false)} />;
  }
  if (error && !items.length) {
    return <Waiting error={error} retry={() => void loadPage(1, false)} />;
  }
  if (!items.length) {
    return (
      <Empty
        title="No receipts yet"
        text="After a completed trip, a professional fare receipt appears here. You can print or save it as a PDF."
        book
      />
    );
  }

  return (
    <div className="space-y-4">
      {printError ? (
        <p role="alert" className="text-sm text-[#B3261E]">
          {printError}
        </p>
      ) : null}
      <p className="text-[13px] text-[#6B6660]">
        Completed trips only{total ? ` · ${total} receipt${total === 1 ? "" : "s"}` : ""}. Open a
        receipt for the fare breakdown, then print or save as PDF.
      </p>
      {items.map((r) => {
        const fareRows: [string, string, boolean?][] = [];
        if (r.rideFare != null && Number(r.rideFare) > 0) {
          fareRows.push(["Ride fare", money(r.rideFare)]);
        }
        fareRows.push(["Subtotal", money(r.subtotal)]);
        if (Number(r.gratuity) > 0) fareRows.push(["Admin, Fuel & Grat", money(r.gratuity)]);
        if (Number(r.hst) > 0) fareRows.push(["HST", money(r.hst)]);
        if (r.waitChargeAmount != null && Number(r.waitChargeAmount) > 0) {
          fareRows.push(["Pickup wait", money(r.waitChargeAmount)]);
        }
        fareRows.push(["Total", money(r.total), true]);
        fareRows.push(["Payment", paymentStatusLabel(r.paymentStatus)]);

        return (
          <details key={r.id} className={`${CARD} group`}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
              <span>
                <span className="block font-bold">
                  {r.serviceDate}
                  {r.serviceTime ? ` · ${r.serviceTime}` : ""}
                </span>
                <span className="block text-[13px] text-[#6B6660]">
                  {r.bookingId} · {r.vehicle}
                </span>
              </span>
              <span className="text-right">
                <span className="block font-bold">{money(r.total)}</span>
                <span className="block text-[13px] font-semibold text-[#8B6914] group-open:hidden">
                  View
                </span>
                <span className="hidden text-[13px] font-semibold text-[#8B6914] group-open:block">
                  Hide
                </span>
              </span>
            </summary>
            <Route ride={r} />
            <dl className="mt-4 space-y-1.5 border-t border-[#EDE8DD] pt-4 text-sm">
              {fareRows.map(([k, v, strong]) => (
                <div key={k} className={`flex justify-between ${strong ? "font-bold" : ""}`}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex flex-wrap gap-3 border-t border-[#EDE8DD] pt-4">
              <button
                type="button"
                className={PRIMARY}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setPrintError("");
                  void printReservationInvoice(r).catch((err: unknown) => {
                    setPrintError(
                      err instanceof Error
                        ? err.message
                        : "Unable to open invoice. Please try again."
                    );
                  });
                }}
              >
                Print / Save PDF
              </button>
              <a
                href={`mailto:reserve@sarjworldwide.ca?subject=${encodeURIComponent(
                  `Receipt question — ${r.bookingId}`
                )}`}
                className={SECONDARY}
              >
                Question about this receipt
              </a>
            </div>
          </details>
        );
      })}
      {hasMore ? (
        <button
          type="button"
          disabled={loadingMore}
          onClick={() => void loadPage(page + 1, true)}
          className={`${SECONDARY} w-full sm:w-auto`}
        >
          {loadingMore ? "Loading…" : "Load more receipts"}
        </button>
      ) : null}
    </div>
  );
}

type Place = { kind: "HOME" | "OFFICE"; address: string };

function PlaceForm({ kind, saved, onChange }: { kind: Place["kind"]; saved?: Place; onChange: () => Promise<void> }) {
  const [address, setAddress] = useState(saved?.address || "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const name = words(kind);

  async function run(path: string, method: string, body?: unknown) {
    setBusy(true);
    const res = await customerFetch(path, { method, body });
    setBusy(false);
    setNote(res.success ? (method === "DELETE" ? "Removed." : "Saved.") : res.error || "Unable to save.");
    if (res.success) {
      if (method === "DELETE") setAddress("");
      await onChange();
    }
  }

  return (
    <form
      className={CARD}
      onSubmit={(e) => {
        e.preventDefault();
        void run("saved-places", "PUT", { kind, address: address.trim() });
      }}
    >
      <label htmlFor={kind} className="block font-bold">
        {name}
      </label>
      <input id={kind} required minLength={3} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={`${name} address`} className={`${INPUT} mt-3`} />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || address.trim() === saved?.address} className={PRIMARY}>
          Save
        </button>
        {saved && (
          <button type="button" disabled={busy} onClick={() => run(`saved-places?kind=${kind}`, "DELETE")} className={SECONDARY}>
            Remove
          </button>
        )}
        <span role="status" className="text-sm text-[#6B6660]">{note}</span>
      </div>
    </form>
  );
}

function Places() {
  const { data, error, reload } = useLoad<{ places: Place[] }>("saved-places");
  if (!data) return <Waiting error={error} retry={reload} />;
  return (
    <div className="space-y-4">
      {(["HOME", "OFFICE"] as const).map((kind) => (
        <PlaceForm key={kind} kind={kind} saved={data.places.find((p) => p.kind === kind)} onChange={reload} />
      ))}
    </div>
  );
}

type Card = { id: string; brand: string; last4: string; expMonth: number | null; expYear: number | null; isDefault: boolean };

function Payments() {
  const { data, error, reload } = useLoad<{ paymentMethods: Card[] }>("payment-methods");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  if (!data) return <Waiting error={error} retry={reload} />;

  const cards = data.paymentMethods;
  const atLimit = cards.length >= MAX_SAVED_CARDS;

  async function run(path: string, method: string, body?: unknown) {
    setBusy(true);
    setProblem("");
    const res = await customerFetch(path, { method, body });
    if (res.success) await reload();
    else setProblem(res.error || "Unable to update the card.");
    setBusy(false);
  }

  async function handleCardSaved(prevCount: number) {
    setAdding(false);
    setProblem("");
    // Stripe may attach the PM a moment after SetupIntent succeeds — retry briefly.
    let list: Card[] = [];
    let lastError = "";
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 450 * attempt));
      const refreshed = await customerFetch<{ paymentMethods: Card[] }>("payment-methods");
      if (!refreshed.success) {
        lastError = refreshed.error || "Unable to refresh cards.";
        continue;
      }
      list = refreshed.paymentMethods || [];
      if (list.length > prevCount || list.length > 0) break;
    }
    await reload();
    if (!list.length && lastError) {
      setProblem(lastError);
      return;
    }
    if (!list.length) {
      setProblem("Card may be saved — pull to refresh if it does not appear yet.");
      return;
    }
    // Mirror app: first saved card becomes default for off-session charges.
    if (list.length === 1 && !list[0].isDefault) {
      await customerFetch("payment-methods/default", {
        method: "POST",
        body: { paymentMethodId: list[0].id },
      });
      await reload();
    }
  }

  return (
    <div className="space-y-4">
      {problem && <p role="alert" className="text-sm text-[#B3261E]">{problem}</p>}

      {adding ? (
        <div className={CARD}>
          <p className="mb-1 text-lg font-bold">Add a card</p>
          <p className="mb-4 text-sm text-[#6B6660]">Saved securely for future rides — no charge now.</p>
          <AddCardForm
            onSaved={() => void handleCardSaved(cards.length)}
            onCancel={() => setAdding(false)}
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#6B6660]">
            {cards.length
              ? `${cards.length} saved card${cards.length === 1 ? "" : "s"} (max ${MAX_SAVED_CARDS}).`
              : "No saved cards yet."}
          </p>
          <button
            type="button"
            disabled={busy || atLimit}
            title={atLimit ? `You can save up to ${MAX_SAVED_CARDS} cards.` : undefined}
            onClick={() => {
              setProblem("");
              setAdding(true);
            }}
            className={PRIMARY}
          >
            Add card
          </button>
        </div>
      )}

      {!cards.length && !adding ? (
        <Empty
          title="No saved cards"
          text="Add a card here or in the SARJ app. It stays on your account for faster checkout."
        />
      ) : null}

      {cards.map((c) => (
        <div key={c.id} className={`${CARD} flex flex-wrap items-center justify-between gap-4`}>
          <div>
            <p className="font-bold">
              {words(c.brand)} •••• {c.last4}
              {c.isDefault && <span className="ml-2 rounded-full bg-[#F5F1E8] px-2.5 py-1 text-xs text-[#8B6914]">Default</span>}
            </p>
            {c.expMonth && (
              <p className="text-[13px] text-[#6B6660]">
                Expires {String(c.expMonth).padStart(2, "0")}/{c.expYear}
              </p>
            )}
          </div>
          <div className="flex gap-3">
            {!c.isDefault && (
              <button type="button" disabled={busy} onClick={() => run("payment-methods/default", "POST", { paymentMethodId: c.id })} className={SECONDARY}>
                Make default
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Remove the card ending ${c.last4}?`)) void run(`payment-methods/${c.id}`, "DELETE");
              }}
              className={SECONDARY}
            >
              Remove
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

type Profile = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  city: string | null;
  photo?: string | null;
};

type PhoneStep = "idle" | "edit" | "otp";

/** Same flow as the SARJ app: new number → SMS OTP → persist via /customer/phone/*. */
function ChangePhone({
  verifiedPhone,
  onVerified,
}: {
  verifiedPhone: string | null;
  onVerified: (customer: Profile) => void;
}) {
  const [step, setStep] = useState<PhoneStep>("idle");
  const [pendingPhone, setPendingPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useCountdown();

  const display =
    verifiedPhone && (formatAuthPhoneE164(verifiedPhone) || normalizeE164(verifiedPhone))
      ? formatAuthPhoneDisplay(verifiedPhone)
      : "No number on file";

  function cancel() {
    setStep("idle");
    setPendingPhone("");
    setCode("");
    setError("");
    setWait(0);
  }

  async function sendOtp() {
    const formatError = validateAuthPhone(pendingPhone);
    if (formatError) {
      setError(formatError);
      return;
    }
    const e164 = formatAuthPhoneE164(pendingPhone);
    if (!e164) {
      setError("Enter a valid phone number.");
      return;
    }
    const current =
      formatAuthPhoneE164(verifiedPhone || "") || normalizeE164(verifiedPhone || "");
    if (current && current === e164) {
      setError("This is already your verified phone number.");
      return;
    }

    setBusy(true);
    setError("");
    const res = await customerFetch("phone/send-otp", { method: "POST", body: { phone: e164 } });
    setBusy(false);
    if (!res.success) {
      setError(res.error || "Unable to send verification code.");
      return;
    }
    setCode("");
    setWait(PHONE_RESEND_SECONDS);
    setStep("otp");
  }

  async function verifyOtp() {
    const value = code.trim();
    if (value.length !== PHONE_OTP_LENGTH) {
      setError(`Enter the ${PHONE_OTP_LENGTH}-digit code.`);
      return;
    }
    const e164 = formatAuthPhoneE164(pendingPhone);
    if (!e164) {
      setError("Invalid phone number.");
      return;
    }

    setBusy(true);
    setError("");
    const res = await customerFetch<{ customer?: Profile }>("phone/verify-otp", {
      method: "POST",
      body: { phone: e164, otp: value },
    });
    setBusy(false);
    if (!res.success || !res.customer) {
      setError(res.error || "Invalid code. Please try again.");
      return;
    }
    updateSessionCustomer(res.customer);
    onVerified(res.customer);
    cancel();
  }

  if (step === "idle") {
    return (
      <div className="sm:col-span-2 space-y-2">
        <label className="block text-sm font-semibold">
          Phone
          <input disabled value={display} className={`${INPUT} mt-1.5 font-normal`} />
        </label>
        <button
          type="button"
          onClick={() => {
            setPendingPhone("");
            setCode("");
            setError("");
            setStep("edit");
          }}
          className={`${SECONDARY} text-[13px]`}
        >
          {verifiedPhone ? "Change phone number" : "Add phone number"}
        </button>
        <p className="text-[12px] text-[#6B6660]">
          We&apos;ll text a {PHONE_OTP_LENGTH}-digit code to verify the new number before saving it.
        </p>
      </div>
    );
  }

  if (step === "edit") {
    return (
      <div className={`${CARD} sm:col-span-2 !border-[#C9A063]/40 space-y-3 bg-[#C9A063]/5`}>
        <p className="text-sm font-bold text-[#1C1C1E]">New phone number</p>
        <label className="block text-sm font-semibold">
          Mobile number
          <input
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="+1 (416) 555-0100"
            value={pendingPhone}
            onChange={(e) => {
              setPendingPhone(e.target.value);
              setError("");
            }}
            className={`${INPUT} mt-1.5 font-normal`}
          />
        </label>
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy || !isAuthPhoneReady(pendingPhone)}
            onClick={() => void sendOtp()}
            className={PRIMARY}
          >
            {busy ? "Sending…" : "Send verification code"}
          </button>
          <button type="button" disabled={busy} onClick={cancel} className={SECONDARY}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`${CARD} sm:col-span-2 !border-[#C9A063]/40 space-y-4 bg-[#C9A063]/5`}>
      <div>
        <p className="text-sm font-bold text-[#1C1C1E]">Verify phone</p>
        <p className="mt-1 text-[13px] text-[#6B6660]">
          Enter the {PHONE_OTP_LENGTH}-digit code sent to{" "}
          <span className="font-semibold text-[#1C1C1E]">{formatAuthPhoneDisplay(pendingPhone)}</span>
          .{" "}
          <button
            type="button"
            className="font-semibold text-[#8B6914] underline underline-offset-2"
            onClick={() => {
              setStep("edit");
              setCode("");
              setError("");
            }}
          >
            Change number
          </button>
        </p>
      </div>
      <CodeInput
        label={`${PHONE_OTP_LENGTH}-digit verification code`}
        value={code}
        onChange={(v) => {
          setCode(v);
          setError("");
        }}
      />
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy || code.length !== PHONE_OTP_LENGTH}
          onClick={() => void verifyOtp()}
          className={PRIMARY}
        >
          {busy ? "Verifying…" : "Verify & save"}
        </button>
        <button type="button" disabled={busy} onClick={cancel} className={SECONDARY}>
          Cancel
        </button>
      </div>
      <Resend
        left={wait}
        busy={busy}
        onResend={() => {
          void sendOtp();
        }}
      />
    </div>
  );
}

function SettingsForm({
  profile,
  onProfileUpdated,
}: {
  profile: Profile;
  onProfileUpdated: (customer: Profile) => void;
}) {
  const [form, setForm] = useState({ firstName: profile.firstName, lastName: profile.lastName, city: profile.city || "" });
  const [phone, setPhone] = useState(profile.phone);
  const [photo, setPhoto] = useState(profile.photo || null);
  const [photoBroken, setPhotoBroken] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPhone(profile.phone);
    setPhoto(profile.photo || null);
    setPhotoBroken(false);
    setForm({ firstName: profile.firstName, lastName: profile.lastName, city: profile.city || "" });
  }, [profile]);

  async function persistPhoto(next: string | null) {
    setUploadingPhoto(true);
    setNote("");
    const res = await customerFetch<{ customer: Profile }>("profile", {
      method: "PATCH",
      body: { photo: next },
    });
    setUploadingPhoto(false);
    if (!res.success || !res.customer) {
      setNote(res.error || "Unable to update photo.");
      return;
    }
    setPhoto(res.customer.photo || null);
    setPhotoBroken(false);
    updateSessionCustomer(res.customer);
    onProfileUpdated(res.customer);
    setNote(next ? "Profile photo updated. It now appears in the header." : "Profile photo removed.");
  }

  async function onPickPhoto(file: File | undefined) {
    if (!file) return;
    setUploadingPhoto(true);
    setNote("");
    const uploaded = await uploadPassengerPhoto(file);
    if (!uploaded.success) {
      setUploadingPhoto(false);
      setNote(uploaded.error);
      return;
    }
    // Persist immediately so the navbar avatar updates without waiting for Save.
    await persistPhoto(uploaded.url);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await customerFetch<{ customer: Profile }>("profile", {
      method: "PATCH",
      body: { ...form, photo },
    });
    setBusy(false);
    setNote(res.success ? "Changes saved." : res.error || "Unable to save.");
    if (res.success && res.customer) {
      updateSessionCustomer(res.customer);
      onProfileUpdated(res.customer);
    }
  }

  const editable = [
    ["firstName", "First name"],
    ["lastName", "Last name"],
    ["city", "City"],
  ] as const;

  const initials = `${form.firstName.charAt(0)}${form.lastName.charAt(0)}`.toUpperCase() || "·";

  return (
    <form onSubmit={save} className={`${CARD} grid gap-4 sm:grid-cols-2`}>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-4 border-b border-[#EDE8DD] pb-5">
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full bg-[#C9A063] ring-2 ring-[#C9A063]/30">
          {photo && !photoBroken ? (
            // eslint-disable-next-line @next/next/no-img-element -- Cloudinary customer photo
            <img
              src={photo}
              alt=""
              className="h-full w-full object-cover"
              onError={() => setPhotoBroken(true)}
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-xl font-bold uppercase text-white">
              {initials}
            </span>
          )}
          {uploadingPhoto ? (
            <span className="absolute inset-0 flex items-center justify-center bg-black/45">
              <Loader2 className="h-6 w-6 animate-spin text-white" />
            </span>
          ) : null}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm font-bold text-[#1C1C1E]">Profile photo</p>
          <p className="text-[13px] text-[#6B6660]">
            Shown in the header next to your name. JPG, PNG, or WebP · max 5MB.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={uploadingPhoto || busy}
              onClick={() => fileRef.current?.click()}
              className={PRIMARY}
            >
              <Camera className="h-4 w-4" strokeWidth={2} />
              {photo ? "Change photo" : "Upload photo"}
            </button>
            {photo ? (
              <button
                type="button"
                disabled={uploadingPhoto || busy}
                onClick={() => void persistPhoto(null)}
                className={SECONDARY}
              >
                Remove
              </button>
            ) : null}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/jpg"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              void onPickPhoto(file);
            }}
          />
        </div>
      </div>

      {editable.map(([key, label]) => (
        <label key={key} className="block text-sm font-semibold">
          {label}
          <input required={key !== "city"} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={`${INPUT} mt-1.5 font-normal`} />
        </label>
      ))}
      <label className="block text-sm font-semibold sm:col-span-2">
        Email
        <input disabled value={profile.email} className={`${INPUT} mt-1.5 font-normal`} />
      </label>
      <ChangePhone
        verifiedPhone={phone}
        onVerified={(customer) => {
          setPhone(customer.phone);
          setNote("Phone number verified and saved.");
          onProfileUpdated(customer);
        }}
      />
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={busy || uploadingPhoto} className={PRIMARY}>
          Save changes
        </button>
        <span role="status" className="text-sm text-[#6B6660]">{note}</span>
      </div>
    </form>
  );
}

function Settings() {
  const { data, error, reload } = useLoad<{ customer: Profile }>("profile");
  if (!data) return <Waiting error={error} retry={reload} />;
  return (
    <SettingsForm
      profile={data.customer}
      onProfileUpdated={() => {
        void reload();
      }}
    />
  );
}

const VIEWS: Record<Section, () => React.ReactNode> = {
  rides: () => <Rides />,
  places: () => <Places />,
  payments: () => <Payments />,
  receipts: () => <Receipts />,
  settings: () => <Settings />,
};

export default function AccountSection({ section }: { section: Section }) {
  const session = useSession();
  const router = useRouter();
  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-10 text-[#1C1C1E]">
      <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl md:text-4xl">
        {ACCOUNT_LINKS.find((l) => l.section === section)?.label}
      </h1>
      <nav aria-label="Account" className="-mx-4 mt-6 flex gap-1 overflow-x-auto border-b border-[#E5E0D5] px-4">
        {ACCOUNT_LINKS.map((l) => (
          <Link
            key={l.section}
            href={`/account/${l.section}`}
            aria-current={l.section === section ? "page" : undefined}
            className={`shrink-0 border-b-2 px-3 pb-3 text-sm font-semibold ${l.section === section ? "border-[#C9A063] text-[#8B6914]" : "border-transparent text-[#6B6660] hover:text-[#1C1C1E]"}`}
          >
            {l.label}
          </Link>
        ))}
      </nav>
      {/* key by customer id so logout → login as someone else never shows the previous wallet/rides */}
      <div className="mt-6">
        {session ? (
          <div key={session.customer.id}>{VIEWS[section]()}</div>
        ) : (
          <div className={`${CARD} h-32 animate-pulse`} />
        )}
      </div>
    </div>
  );
}
