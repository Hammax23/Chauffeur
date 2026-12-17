"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Car, ChevronDown, ChevronRight, CreditCard, LogOut, MapPin, ReceiptText, SlidersHorizontal, UserRound } from "lucide-react";
import { clearSession, useSession, type PassengerSession } from "./api";

export const ACCOUNT_LINKS = [
  { section: "rides", label: "My rides", Icon: Car },
  { section: "places", label: "Saved places", Icon: MapPin },
  { section: "payments", label: "Payment methods", Icon: CreditCard },
  { section: "receipts", label: "Receipts", Icon: ReceiptText },
  { section: "settings", label: "Account settings", Icon: SlidersHorizontal },
] as const;

// Same shape, type and hover as the header's "Online Reservation" button.
const BUTTON = "inline-flex items-center justify-center gap-2 rounded-md border uppercase tracking-[0.14em] font-semibold transition-all duration-300 whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A063]";
const ON_DARK = `${BUTTON} border-[#C9A063]/70 bg-white/[0.06] text-[#F0E6D3] hover:bg-[#C9A063] hover:border-[#C9A063] hover:text-white hover:shadow-[0_0_24px_rgba(201,160,99,0.35)]`;
const SOLID = `inline-flex w-full min-h-12 items-center justify-center text-sm gap-2 rounded-full bg-[#1C1C1E] font-bold text-white transition-colors hover:bg-black disabled:cursor-not-allowed disabled:opacity-50`;
const OUTLINE = "inline-flex w-full min-h-12 items-center justify-center text-sm rounded-full border border-[#1C1C1E]/25 bg-white font-bold text-[#1C1C1E] transition-colors hover:border-[#1C1C1E] disabled:opacity-50";

/** Round avatar: uploaded photo when present, otherwise initials (navbar + menus). */
function Avatar({
  customer,
  className,
}: {
  customer: PassengerSession["customer"];
  className: string;
}) {
  const [broken, setBroken] = useState(false);
  const photo = customer.photo?.trim() || "";
  useEffect(() => {
    setBroken(false);
  }, [photo]);
  const showPhoto = !!photo && !broken;

  if (showPhoto) {
    return (
      <span
        aria-hidden
        className={`relative shrink-0 overflow-hidden rounded-full bg-[#C9A063] ring-1 ring-white/25 ${className}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- remote Cloudinary URL from customer profile */}
        <img
          src={photo}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setBroken(true)}
        />
      </span>
    );
  }

  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full bg-[#C9A063] font-bold uppercase tracking-normal text-white ${className}`}
    >
      {customer.firstName.charAt(0)}
      {customer.lastName.charAt(0)}
    </span>
  );
}

/** Desktop header button with its drop-down panel. */
export function AccountMenu() {
  const session = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={root} className="relative hidden lg:block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        className={`${ON_DARK} h-[42px] gap-1.5 text-[11px] xl:text-[12px] ${session ? "pl-1.5 pr-2.5 xl:pr-3" : "px-3 xl:px-4"}`}
      >
        {session ? (
          <>
            <Avatar customer={session.customer} className="h-7 w-7 text-[11px]" />
            <span className="max-w-[72px] truncate max-xl:sr-only xl:max-w-[90px]">{session.customer.firstName}</span>
          </>
        ) : (
          <>
            <UserRound aria-hidden className="h-4 w-4" strokeWidth={2} />
            <span className="max-xl:sr-only">Sign in</span>
          </>
        )}
        <ChevronDown aria-hidden className={`h-3.5 w-3.5 opacity-80 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-3 w-[320px] overflow-hidden rounded-2xl border border-[#C9A063]/25 bg-white text-left text-[#1C1C1E] shadow-[0_24px_60px_rgba(0,0,0,0.28)]">
          {session ? (
            <>
              <div className="flex items-center gap-3 border-b border-[#EDE8DD] px-5 py-4">
                <Avatar customer={session.customer} className="h-11 w-11 text-sm" />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-bold">
                    {session.customer.firstName} {session.customer.lastName}
                  </span>
                  <span className="block truncate text-[13px] text-[#6B6660]">{session.customer.email}</span>
                </span>
              </div>
              <ul className="py-2">
                {ACCOUNT_LINKS.map(({ section, label, Icon }) => (
                  <li key={section}>
                    <Link
                      href={`/account/${section}`}
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3.5 px-5 py-2.5 text-[15px] transition-colors hover:bg-[#C9A063]/10 focus-visible:bg-[#C9A063]/10 focus-visible:outline-none"
                    >
                      <Icon aria-hidden className="h-[18px] w-[18px] text-[#8B6914]" strokeWidth={1.75} />
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="border-t border-[#EDE8DD] py-2">
                <button
                  type="button"
                  onClick={() => {
                    clearSession();
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-3.5 px-5 py-2.5 text-[15px] transition-colors hover:bg-[#C9A063]/10 focus-visible:bg-[#C9A063]/10 focus-visible:outline-none"
                >
                  <LogOut aria-hidden className="h-[18px] w-[18px] text-[#8B6914]" strokeWidth={1.75} />
                  Log out
                </button>
              </div>
            </>
          ) : (
            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B6914]">The SARJ standard</p>
              <p className="mt-2 text-xl font-bold tracking-tight text-gray-900">
                Your SARJ <span className="text-[#A68B5B]">account</span>
              </p>
              <p className="mt-2 text-sm leading-6 text-[#6B6660]">
                See your upcoming rides, saved places and receipts in one place.
              </p>
              <div className="mt-5 space-y-2.5">
                <Link href="/login" onClick={() => setOpen(false)} className={SOLID}>
                  Log in
                </Link>
                <Link href="/register" onClick={() => setOpen(false)} className={OUTLINE}>
                  Create account
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The same choices inside the dark mobile menu. */
export function MobileAccountMenu({ onNavigate }: { onNavigate: () => void }) {
  const session = useSession();
  const button = `${ON_DARK} w-full min-h-12 text-sm`;

  if (!session) {
    return (
      <div className="grid grid-cols-2 gap-2">
        <Link href="/login" onClick={onNavigate} className={button}>
          Log in
        </Link>
        <Link href="/register" onClick={onNavigate} className={`${button} !tracking-[0.06em]`}>
          Create account
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-white/10 py-2">
      <div className="flex items-center gap-3 px-4 py-2 text-white">
        <Avatar customer={session.customer} className="h-10 w-10 text-sm" />
        <span className="min-w-0">
          <span className="block truncate text-base font-semibold">
            {session.customer.firstName} {session.customer.lastName}
          </span>
          <span className="block truncate text-xs text-white/60">{session.customer.email}</span>
        </span>
      </div>
      {ACCOUNT_LINKS.map(({ section, label, Icon }) => (
        <Link key={section} href={`/account/${section}`} onClick={onNavigate} className="flex items-center gap-3 px-4 py-2.5 text-base text-white">
          <Icon aria-hidden className="h-[18px] w-[18px] text-[#C9A063]" strokeWidth={1.75} />
          {label}
        </Link>
      ))}
      <button
        type="button"
        onClick={() => {
          clearSession();
          onNavigate();
        }}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-base text-white"
      >
        <LogOut aria-hidden className="h-[18px] w-[18px] text-[#C9A063]" strokeWidth={1.75} />
        Log out
      </button>
    </div>
  );
}
