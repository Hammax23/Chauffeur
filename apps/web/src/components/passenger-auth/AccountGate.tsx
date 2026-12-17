"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import AuthShell from "./AuthShell";
import { clearSession, readSession, type PassengerSession } from "./api";
import { Heading, outlineButton, primaryButton, textButton } from "./ui";

/** Shown after sign-up, and on /account for a signed-in passenger. */
export function SignedIn({
  firstName,
  isNew,
  onSignOut,
  continueHref,
}: {
  firstName: string;
  isNew?: boolean;
  onSignOut: () => void;
  /** After register from booking flow — e.g. /reservation */
  continueHref?: string;
}) {
  const resumeBooking = continueHref && continueHref.startsWith("/reservation");
  const next = [
    ["My rides", "Upcoming and past trips", "/account/rides"],
    ["Receipts", "Fare details for completed rides", "/account/receipts"],
    ["Account settings", "Your name and city", "/account/settings"],
  ];
  return (
    <AuthShell>
      <span aria-hidden className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#1C1C1E] text-white mx-auto">
        <Check className="h-6 w-6" strokeWidth={2.5} />
      </span>
      <Heading
        title={isNew ? "Welcome to SARJ," : "Welcome back,"}
        accent={firstName}
        sub={isNew ? "Your passenger account is ready." : "You're signed in."}
      />
      <div className="mb-5 space-y-2.5">
        <Link href={resumeBooking ? continueHref! : "/reservation"} className={primaryButton}>
          {resumeBooking ? "Continue booking" : "Book a ride"}
        </Link>
        <Link href={resumeBooking ? "/account" : "/"} className={outlineButton}>
          {resumeBooking ? "Go to My account" : "Go to home"}
        </Link>
      </div>
      <ul className="mb-3 space-y-2">
        {next.map(([name, detail, href]) => (
          <li key={name}>
            <Link href={href} className="block rounded-2xl border border-[#EAE4DB] bg-white px-5 py-2.5 transition-colors hover:border-[#1C1C1E]">
              <span className="block text-[15px] font-bold">{name}</span>
              <span className="block text-[13px] text-[#6B6660]">{detail}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-center text-sm">
        <button type="button" onClick={onSignOut} className={textButton}>
          Sign out
        </button>
      </p>
    </AuthShell>
  );
}

export default function AccountGate() {
  // undefined until the browser has been asked for a saved session.
  const [session, setSession] = useState<PassengerSession | null | undefined>(undefined);
  useEffect(() => setSession(readSession()), []);

  if (session === undefined) return <main className="min-h-dvh bg-[#F1EDE5]" aria-busy="true" />;

  if (session) {
    return (
      <SignedIn
        firstName={session.customer.firstName}
        onSignOut={() => {
          clearSession();
          setSession(null);
        }}
      />
    );
  }

  return (
    <AuthShell>
      <Heading title="Welcome to" accent="SARJ" sub="Sign in or create your account to book rides across Canada." />
      <div className="space-y-3">
        <Link href="/login" className={primaryButton}>
          Sign in
        </Link>
        <Link href="/register" className={outlineButton}>
          Create account
        </Link>
      </div>
      <p className="mt-6 text-center text-xs text-[#6B6660]">24/7 support · No card needed to sign up</p>
    </AuthShell>
  );
}
