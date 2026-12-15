"use client";

import { useEffect, useId, useState } from "react";
import { Check, CircleAlert, Eye, EyeOff, Loader2 } from "lucide-react";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A68B5B]";

export const primaryButton = `flex min-h-12 w-full items-center justify-center text-base gap-2 rounded-full bg-[#1C1C1E] font-bold text-white transition-colors hover:bg-black disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
export const outlineButton = `flex min-h-12 w-full items-center justify-center text-base rounded-full border border-[#1C1C1E]/25 bg-white font-bold text-[#1C1C1E] transition-colors hover:border-[#1C1C1E] disabled:opacity-50 ${FOCUS}`;
export const textButton = `rounded font-semibold text-[#8B6914] underline underline-offset-2 disabled:cursor-default disabled:text-[#6B6660] disabled:no-underline ${FOCUS}`;

/** Large centred title, the last words in gold. */
export function Heading({ title, accent, sub }: { title: string; accent: string; sub?: React.ReactNode }) {
  return (
    <header className="mb-5 text-center">
      <h1 className="text-3xl font-extrabold leading-[1.15] tracking-tight text-[#1C1C1E] lg:text-[34px]">
        {title} {accent}
      </h1>
      {sub && <p className="mt-1.5 text-[15px] leading-5 text-[#6B6B70] [@media(max-height:780px)]:hidden text-[#6B6660]">{sub}</p>}
    </header>
  );
}

export function StepLabel({
  step,
  name,
  of = 3,
}: {
  step: number;
  name: string;
  of?: number;
}) {
  return (
    <p className="mb-3 text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B6914]">
      Step {step} of {of} · {name}
    </p>
  );
}

type FieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange"> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
};

/** The label shows as the placeholder and is still read out by screen readers. */
export function Field({ label, value, onChange, invalid, type = "text", ...rest }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const password = type === "password";
  return (
    <div
      className={`flex h-12 items-center gap-3 rounded-2xl border bg-white px-[18px] shadow-[0_1px_2px_rgba(28,28,30,0.04)] focus-within:border-[#C9A063] focus-within:ring-2 focus-within:ring-[#C9A063]/30 ${
        invalid ? "border-[#B3261E]" : "border-[#EAE4DB]"
      }`}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        {...rest}
        id={id}
        placeholder={label}
        type={password && shown ? "text" : type}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 border-0 bg-transparent p-0 text-base outline-none placeholder:text-[#8A857D]"
      />
      {password && (
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? "Hide password" : "Show password"}
          className={`rounded text-[#6B6660] ${FOCUS}`}
        >
          {shown ? <EyeOff aria-hidden className="h-5 w-5" /> : <Eye aria-hidden className="h-5 w-5" />}
        </button>
      )}
    </div>
  );
}

export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex items-start gap-2.5 text-[13px] leading-5">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#1C1C1E]" />
      <span>{children}</span>
    </label>
  );
}

/** One real input (so SMS autofill and paste work) drawn as six boxes. */
export function CodeInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <div className="relative">
      <input
        aria-label={label}
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        className="absolute inset-0 z-10 h-full w-full cursor-text text-base opacity-0"
      />
      <div aria-hidden className="grid grid-cols-6 gap-2.5">
        {Array.from({ length: 6 }, (_, i) => {
          const active = focused && i === Math.min(value.length, 5);
          return (
            <span
              key={i}
              className={`flex h-16 items-center justify-center rounded-xl border bg-white text-2xl tabular-nums ${
                active ? "border-[#C9A063] ring-2 ring-[#C9A063]/30" : "border-[#DDD8CE]"
              }`}
            >
              {value[i] ?? ""}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function Submit({ busy, disabled, children }: { busy: boolean; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={busy || disabled} className={primaryButton}>
      {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="flex items-start justify-center gap-2 text-[13px] leading-5 text-[#B3261E]">
      <CircleAlert aria-hidden className="mt-px h-[18px] w-[18px] shrink-0" />
      {children}
    </p>
  );
}

export function PasswordRules({ password, confirm }: { password: string; confirm: string }) {
  const rules = [
    { met: password.length >= 8, label: "8+ characters" },
    { met: password.length > 0 && password === confirm, label: "Passwords match" },
  ];
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
      {rules.map((rule) => (
        <li key={rule.label} className={`flex items-center gap-1.5 ${rule.met ? "" : "text-[#6B6660]"}`}>
          {rule.met ? (
            <Check aria-hidden className="h-3.5 w-3.5 text-[#1E6B45]" strokeWidth={3} />
          ) : (
            <span aria-hidden className="mx-[3px] h-1.5 w-1.5 rotate-45 border border-current" />
          )}
          {rule.label}
          <span className="sr-only">{rule.met ? " met" : " not met"}</span>
        </li>
      ))}
    </ul>
  );
}

/** Seconds left before another code may be requested. */
export function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const timer = window.setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);
  return [left, setLeft] as const;
}

export function Resend({ left, onResend, busy }: { left: number; onResend: () => void; busy: boolean }) {
  return (
    <p className="text-center text-sm text-[#6B6660]">
      Didn&apos;t get it?{" "}
      <button type="button" onClick={onResend} disabled={busy || left > 0} className={`${textButton} text-[#1C1C1E]`}>
        Resend code{left > 0 ? ` · 00:${String(left).padStart(2, "0")}` : ""}
      </button>
    </p>
  );
}
