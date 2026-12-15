"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ACCOUNT_LINKS } from "./AccountMenu";
import { customerFetch, updateSessionCustomer, useSession } from "./api";

export type Section = (typeof ACCOUNT_LINKS)[number]["section"];

type Ride = {
  id: string;
  bookingId: string;
  status: string;
  serviceDate: string;
  serviceTime: string;
  serviceType: string;
  vehicle: string;
  pickupLocation: string;
  dropoffLocation: string;
  subtotal: number | string;
  hst: number | string;
  gratuity: number | string;
  total: number | string;
  paymentStatus: string;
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
          text="Rides booked in the SARJ app with this account appear here."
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

function Receipts() {
  const { data, error, reload } = useLoad<{ reservations: Ride[] }>("reservations?scope=history&status=DONE");
  if (!data) return <Waiting error={error} retry={reload} />;
  if (!data.reservations.length) return <Empty title="No receipts yet" text="A receipt appears here after each completed ride." />;
  return (
    <div className="space-y-4">
      {data.reservations.map((r) => (
        <details key={r.id} className={`${CARD} group`}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
            <span>
              <span className="block font-bold">{r.serviceDate}</span>
              <span className="block text-[13px] text-[#6B6660]">{r.bookingId} · {r.vehicle}</span>
            </span>
            <span className="text-right">
              <span className="block font-bold">{money(r.total)}</span>
              <span className="block text-[13px] font-semibold text-[#8B6914] group-open:hidden">View</span>
              <span className="hidden text-[13px] font-semibold text-[#8B6914] group-open:block">Hide</span>
            </span>
          </summary>
          <Route ride={r} />
          <dl className="mt-4 space-y-1.5 border-t border-[#EDE8DD] pt-4 text-sm">
            {[
              ["Subtotal", money(r.subtotal)],
              ["HST", money(r.hst)],
              ["Gratuity", money(r.gratuity)],
              ["Total", money(r.total)],
              ["Payment", words(r.paymentStatus)],
            ].map(([k, v]) => (
              <div key={k} className={`flex justify-between ${k === "Total" ? "font-bold" : ""}`}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </details>
      ))}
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
  if (!data) return <Waiting error={error} retry={reload} />;

  async function run(path: string, method: string, body?: unknown) {
    setBusy(true);
    setProblem("");
    const res = await customerFetch(path, { method, body });
    if (res.success) await reload();
    else setProblem(res.error || "Unable to update the card.");
    setBusy(false);
  }

  if (!data.paymentMethods.length) return <Empty title="No saved cards" text="Add a card in the SARJ app and it will show here." />;
  return (
    <div className="space-y-4">
      {problem && <p role="alert" className="text-sm text-[#B3261E]">{problem}</p>}
      {data.paymentMethods.map((c) => (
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

type Profile = { id: string; firstName: string; lastName: string; email: string; phone: string | null; city: string | null };

function SettingsForm({ profile }: { profile: Profile }) {
  const [form, setForm] = useState({ firstName: profile.firstName, lastName: profile.lastName, city: profile.city || "" });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await customerFetch<{ customer: Profile }>("profile", { method: "PATCH", body: form });
    setBusy(false);
    setNote(res.success ? "Changes saved." : res.error || "Unable to save.");
    if (res.success) updateSessionCustomer(res.customer);
  }

  const editable = [
    ["firstName", "First name"],
    ["lastName", "Last name"],
    ["city", "City"],
  ] as const;

  return (
    <form onSubmit={save} className={`${CARD} grid gap-4 sm:grid-cols-2`}>
      {editable.map(([key, label]) => (
        <label key={key} className="block text-sm font-semibold">
          {label}
          <input required={key !== "city"} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={`${INPUT} mt-1.5 font-normal`} />
        </label>
      ))}
      <label className="block text-sm font-semibold">
        Email
        <input disabled value={profile.email} className={`${INPUT} mt-1.5 font-normal`} />
      </label>
      <label className="block text-sm font-semibold">
        Phone
        <input disabled value={profile.phone || ""} className={`${INPUT} mt-1.5 font-normal`} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className={PRIMARY}>
          Save changes
        </button>
        <span role="status" className="text-sm text-[#6B6660]">{note}</span>
      </div>
      <p className="text-[13px] text-[#6B6660] sm:col-span-2">To change your email or phone number, contact us or use the SARJ app.</p>
    </form>
  );
}

function Settings() {
  const { data, error, reload } = useLoad<{ customer: Profile }>("profile");
  if (!data) return <Waiting error={error} retry={reload} />;
  return <SettingsForm profile={data.customer} />;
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
      <div className="mt-6">{session ? VIEWS[section]() : <div className={`${CARD} h-32 animate-pulse`} />}</div>
    </div>
  );
}
