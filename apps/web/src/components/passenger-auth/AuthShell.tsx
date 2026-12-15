"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Headset, MapPin, Receipt } from "lucide-react";

const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A68B5B]";

function Wordmark() {
  return (
    <Link href="/" aria-label="SARJ Worldwide home" className={`inline-block rounded-lg ${focusRing}`}>
      <Image src="/logo1.png" alt="SARJ Worldwide" width={160} height={63} priority className="h-[68px] w-auto brightness-[0.62] contrast-125 saturate-150 [@media(max-height:720px)]:h-12" />
    </Link>
  );
}

const PERKS = [
  { icon: MapPin, label: "Track your chauffeur" },
  { icon: Receipt, label: "Receipts in one place" },
  { icon: Headset, label: "24/7 concierge" },
];

/** A card with the form beside a passenger photo; on phones the photo is a header. */
export default function AuthShell({
  children,
  footer,
  onBack,
}: {
  children: React.ReactNode;
  /** Prompt under the form, e.g. "Have an account? Sign in". */
  footer?: React.ReactNode;
  onBack?: () => void;
}) {
  return (
    <main
      data-passenger-auth
      className="min-h-dvh bg-white font-sans text-[#1C1C1E] [color-scheme:light] selection:bg-[#C9A063]/30 lg:flex lg:items-center lg:justify-center lg:bg-[#EDE8DF] lg:p-6"
    >
      {/* The floating contact button would sit on top of the form buttons. */}
      <style>{`body:has([data-passenger-auth]) [data-floating-contact]{display:none}`}</style>

      <div className="flex w-full flex-col lg:h-[calc(100dvh-3rem)] lg:max-h-[920px] lg:min-h-[640px] lg:max-w-[1180px] lg:flex-row-reverse lg:gap-3 lg:rounded-[32px] lg:bg-white lg:p-3 lg:shadow-[0_30px_80px_rgba(28,28,30,0.14)]">
        <div className="relative h-56 shrink-0 overflow-hidden bg-[#1C1C1E] lg:h-auto lg:flex-1 lg:rounded-[24px]">
          <Image
            src="/auth/passenger-ride.jpg"
            alt="A passenger checking their phone in the back of a chauffeured car in Toronto"
            fill
            priority
            sizes="(min-width: 1024px) 640px, 100vw"
            className="object-cover object-[35%_10%] lg:object-[35%_24%]"
          />
          <div aria-hidden className="absolute inset-x-0 bottom-0 hidden h-1/2 bg-gradient-to-t from-black/85 via-black/45 to-transparent lg:block" />
          <div className="absolute inset-x-0 bottom-0 hidden p-8 text-white lg:block">
            <p className="max-w-[460px] text-3xl font-bold leading-tight tracking-tight">
              Your chauffeur, <span className="text-[#E0C08A]">one tap away.</span>
            </p>
            <ul className="mt-5 flex flex-wrap gap-2">
              {PERKS.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-[13px] font-medium backdrop-blur-md">
                  <Icon aria-hidden className="h-4 w-4 text-[#E0C08A]" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="relative -mt-6 flex flex-col rounded-t-[28px] bg-gradient-to-b from-[#F7F4EF] to-[#EAE4DB] px-6 pb-6 pt-5 lg:mt-0 lg:w-[480px] lg:shrink-0 lg:overflow-y-auto lg:rounded-[24px] lg:px-10 lg:py-5">
          <div className="relative flex min-h-14 shrink-0 items-center justify-center pt-1">
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className={`absolute left-0 rounded-full p-2 hover:bg-[#F5F1E8] ${focusRing}`}
              >
                <ArrowLeft aria-hidden className="h-5 w-5" />
              </button>
            ) : (
              <Link
                href="/"
                aria-label="Back to home"
                className={`absolute left-0 inline-flex items-center gap-1 rounded-full px-2.5 py-2 text-[13px] font-medium text-[#6B6660] hover:bg-[#F5F1E8] hover:text-[#1C1C1E] ${focusRing}`}
              >
                <ArrowLeft aria-hidden className="h-4 w-4" />
                Home
              </Link>
            )}
            <Wordmark />
          </div>
          {/* Auto margins centre short forms and let tall ones scroll from the top. */}
          <div className="mx-auto my-auto w-full max-w-[380px] py-3">{children}</div>
        <footer className="shrink-0 space-y-1.5 text-center text-sm text-[#6B6660]">
            {footer && <p>{footer}</p>}
            <p className="text-[11px]">
              By continuing you agree to our{" "}
              <Link href="/terms-of-service" className="underline underline-offset-2">
                Terms
              </Link>{" "}
              and{" "}
              <Link href="/privacy-policy" className="underline underline-offset-2">
                Privacy Policy
              </Link>
            </p>
          </footer>
        </div>
      </div>
    </main>
  );
}
