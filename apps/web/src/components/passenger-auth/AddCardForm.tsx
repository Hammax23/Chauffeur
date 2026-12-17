"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { Loader2 } from "lucide-react";
import { customerFetch } from "./api";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";

const PRIMARY =
  "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#1C1C1E] px-6 text-sm font-bold text-white transition-colors hover:bg-black disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";
const SECONDARY =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-[#1C1C1E]/25 bg-white px-5 text-sm font-bold text-[#1C1C1E] transition-colors hover:border-[#1C1C1E] disabled:opacity-50";

function SetupForm({
  onSaved,
  onCancel,
}: {
  onSaved: () => void;
  onCancel: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setError("");

    const { error: setupError, setupIntent } = await stripe.confirmSetup({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/account/payments`,
      },
      redirect: "if_required",
    });

    if (setupError) {
      setError(setupError.message || "Card was not saved.");
      setBusy(false);
      return;
    }

    if (setupIntent?.status === "succeeded") {
      onSaved();
      return;
    }

    // Rare: bank / 3DS path still finishing — wait briefly then treat as saved.
    if (setupIntent?.status === "processing") {
      await new Promise((r) => setTimeout(r, 800));
      onSaved();
      return;
    }

    setError("Card was not saved. Please try again.");
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {!ready ? (
        <div className="flex items-center gap-2 py-4 text-sm text-[#6B6660]">
          <Loader2 className="h-4 w-4 animate-spin text-[#C9A063]" />
          Loading secure card form…
        </div>
      ) : null}
      <PaymentElement
        options={{ layout: "tabs" }}
        onReady={() => setReady(true)}
        onLoadError={(event) => {
          setError(event?.error?.message || "Card form failed to load.");
          setReady(false);
        }}
      />
      {error ? (
        <p role="alert" className="text-sm text-[#B3261E]">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={!stripe || !ready || busy} className={PRIMARY}>
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving…
            </>
          ) : (
            "Save card"
          )}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={SECONDARY}>
          Cancel
        </button>
      </div>
      <p className="text-[12px] leading-5 text-[#6B6660]">
        Card details are handled by Stripe. SARJ never stores your full card number.
      </p>
    </form>
  );
}

/**
 * Website wallet: same SetupIntent API as the SARJ app (no charge).
 */
export default function AddCardForm({
  onSaved,
  onCancel,
}: {
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [bootError, setBootError] = useState("");
  const [loading, setLoading] = useState(true);
  const [stripePromise, setStripePromise] = useState<Promise<Stripe | null> | null>(null);

  useEffect(() => {
    if (!publishableKey || !publishableKey.startsWith("pk_")) {
      setBootError(
        "Payments are not configured. Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY and restart the server."
      );
      setLoading(false);
      return;
    }
    setStripePromise(loadStripe(publishableKey));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setBootError("");
      const res = await customerFetch<{
        setupIntentClientSecret?: string;
      }>("payment-methods/setup-intent", { method: "POST", body: {} });
      if (cancelled) return;
      if (!res.success || !res.setupIntentClientSecret) {
        setBootError(res.error || "Could not start card setup.");
        setLoading(false);
        return;
      }
      setClientSecret(res.setupIntentClientSecret);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const options = useMemo(
    () =>
      clientSecret
        ? {
            clientSecret,
            appearance: {
              theme: "stripe" as const,
              variables: {
                colorPrimary: "#C9A063",
                colorBackground: "#ffffff",
                colorText: "#1C1C1E",
                colorDanger: "#B3261E",
                borderRadius: "12px",
              },
            },
          }
        : undefined,
    [clientSecret]
  );

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-6 text-sm text-[#6B6660]">
        <Loader2 className="h-4 w-4 animate-spin text-[#C9A063]" />
        Preparing secure card form…
      </div>
    );
  }

  if (bootError || !clientSecret || !stripePromise || !options) {
    return (
      <div className="space-y-4">
        <p role="alert" className="text-sm text-[#B3261E]">
          {bootError || "Unable to open card form."}
        </p>
        <button type="button" onClick={onCancel} className={SECONDARY}>
          Close
        </button>
      </div>
    );
  }

  return (
    <Elements stripe={stripePromise} options={options}>
      <SetupForm onSaved={onSaved} onCancel={onCancel} />
    </Elements>
  );
}
