"use client";

import { useState, useEffect, useMemo, type ReactNode } from "react";
import {
  PaymentElement,
  useStripe,
  useElements,
  Elements,
} from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { Loader2, CheckCircle, AlertCircle, CreditCard } from "lucide-react";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";

interface PaymentFormProps {
  disabled?: boolean;
  beforeSubmit?: ReactNode;
  onSuccess: (paymentIntentId: string) => void;
  onError: (error: string) => void;
  onCardComplete?: (complete: boolean) => void;
}

function PaymentForm({
  disabled,
  beforeSubmit,
  onSuccess,
  onError,
  onCardComplete,
}: PaymentFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [isProcessing, setIsProcessing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [elementReady, setElementReady] = useState(false);
  const [elementError, setElementError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements || disabled) {
      return;
    }

    setIsProcessing(true);
    setMessage(null);

    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/reservation?success=true`,
      },
      redirect: "if_required",
    });

    if (error) {
      setMessage(error.message || "Payment failed");
      onError(error.message || "Payment failed");
      setIsProcessing(false);
    } else if (paymentIntent && paymentIntent.status === "succeeded") {
      setMessage("Payment successful!");
      onSuccess(paymentIntent.id);
      setIsProcessing(false);
    } else {
      setIsProcessing(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="bg-white rounded-xl border border-gray-200/60 p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-4">
          <CreditCard className="w-5 h-5 text-[#C9A063]" />
          <span className="text-[15px] font-semibold text-gray-900">Payment Details</span>
        </div>

        {!elementReady && !elementError ? (
          <div className="flex items-center gap-2 py-6 text-gray-500 text-[13px]">
            <Loader2 className="w-4 h-4 animate-spin text-[#C9A063]" />
            Loading card form…
          </div>
        ) : null}

        {elementError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-3 text-[13px] text-red-700">
            {elementError}
          </div>
        ) : null}

        <div className={elementReady ? "min-h-[120px]" : "min-h-0"}>
          <PaymentElement
            options={{
              layout: "tabs",
            }}
            onReady={() => {
              setElementReady(true);
              setElementError(null);
            }}
            onChange={(event) => {
              onCardComplete?.(Boolean(event.complete));
            }}
            onLoadError={(event) => {
              const msg =
                event?.error?.message ||
                "Card form failed to load. Check that Stripe publishable and secret keys are from the same account, then restart the server.";
              setElementError(msg);
              setElementReady(false);
              onCardComplete?.(false);
              onError(msg);
            }}
          />
        </div>
      </div>

      {message && (
        <div
          className={`flex items-center gap-2 p-4 rounded-xl ${
            message.includes("successful")
              ? "bg-green-50 border border-green-200 text-green-700"
              : "bg-red-50 border border-red-200 text-red-700"
          }`}
        >
          {message.includes("successful") ? (
            <CheckCircle className="w-5 h-5 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
          )}
          <span className="text-[14px]">{message}</span>
        </div>
      )}

      {beforeSubmit}

      <button
        type="submit"
        id="reservation-pay-cta"
        disabled={!stripe || isProcessing || disabled || !elementReady || !!elementError}
        className="w-full min-h-12 flex items-center justify-center gap-2 bg-[#C9A063] text-white px-6 py-4 rounded-xl text-[16px] font-semibold hover:bg-[#B8935A] disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 shadow-lg shadow-[#C9A063]/20"
      >
        {isProcessing ? (
          <>
            <Loader2 className="w-5 h-5 animate-spin" />
            Processing Payment...
          </>
        ) : (
          <>
            <CreditCard className="w-5 h-5" />
            Pay & Confirm Reservation
          </>
        )}
      </button>
    </form>
  );
}

export interface StripePaymentProps {
  amountCents: number;
  amountLabel?: string;
  vehicleId: string;
  bookingMode: "distance" | "hourly";
  distanceMeters: number;
  hourlyDuration: number;
  stopCount: number;
  childSeatCount: number;
  meetGreet: boolean;
  bouquetFlowers: boolean;
  gratuityPercent: number;
  pickupLocation?: string;
  email: string;
  disabled?: boolean;
  beforeSubmit?: ReactNode;
  onSuccess: (paymentIntentId: string) => void;
  onError: (error: string) => void;
  onCardComplete?: (complete: boolean) => void;
  metadata?: Record<string, string>;
  /** Passenger JWT when signed in — server attaches customerId and enforces balance/block. */
  authToken?: string | null;
}

export default function StripePayment({
  amountCents,
  vehicleId,
  bookingMode,
  distanceMeters,
  hourlyDuration,
  stopCount,
  childSeatCount,
  meetGreet,
  bouquetFlowers,
  gratuityPercent,
  pickupLocation,
  email,
  disabled,
  beforeSubmit,
  onSuccess,
  onError,
  onCardComplete,
  metadata,
  authToken,
}: StripePaymentProps) {
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stripePromise, setStripePromise] = useState<Promise<Stripe | null> | null>(null);

  useEffect(() => {
    if (!publishableKey || !publishableKey.startsWith("pk_")) {
      setError(
        "Stripe publishable key is missing. Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY and restart the server."
      );
      return;
    }
    setStripePromise(loadStripe(publishableKey));
  }, []);

  useEffect(() => {
    // New PaymentIntent / amount change → card form remounts; reset completeness
    onCardComplete?.(false);

    if (amountCents <= 0) {
      setError(
        "Invalid amount. Please complete your trip details and wait for the route/price to calculate."
      );
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    fetch("/api/create-payment-intent", {
      method: "POST",
      headers,
      body: JSON.stringify({
        amount: amountCents,
        vehicleId,
        bookingMode,
        distanceMeters,
        hourlyDuration,
        stopCount,
        childSeatCount,
        meetGreet,
        bouquetFlowers,
        gratuityPercent,
        pickupLocation,
        currency: "cad",
        email,
        metadata,
      }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (res.status === 401 || data.code === "SESSION_EXPIRED") {
          const { clearSession } = await import("@/components/passenger-auth/api");
          clearSession();
        }
        return { res, data };
      })
      .then(({ res, data }) => {
        if (data.error) {
          setError(
            data.code === "SESSION_EXPIRED" || res.status === 401
              ? "Your session expired. Sign in again, or continue booking as a guest."
              : data.error
          );
          setClientSecret(null);
        } else {
          setClientSecret(data.clientSecret);
        }
        setLoading(false);
      })
      .catch(() => {
        setError("Failed to initialize payment");
        setLoading(false);
      });
  }, [
    amountCents,
    vehicleId,
    bookingMode,
    distanceMeters,
    hourlyDuration,
    stopCount,
    childSeatCount,
    meetGreet,
    bouquetFlowers,
    gratuityPercent,
    pickupLocation,
    email,
    metadata,
    authToken,
    onCardComplete,
  ]);

  const elementsOptions = useMemo(
    () =>
      clientSecret
        ? {
            clientSecret,
            appearance: {
              theme: "stripe" as const,
              variables: {
                colorPrimary: "#C9A063",
                colorBackground: "#ffffff",
                colorText: "#1f2937",
                colorDanger: "#ef4444",
                fontFamily: "Inter, system-ui, sans-serif",
                borderRadius: "12px",
              },
            },
          }
        : undefined,
    [clientSecret]
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <Loader2 className="w-8 h-8 text-[#C9A063] animate-spin mb-3" />
        <p className="text-gray-600 text-[14px]">Initializing secure payment...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-8 px-4">
        <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mb-4">
          <AlertCircle className="w-6 h-6 text-red-500" />
        </div>
        <p className="text-red-600 text-[14px] text-center mb-4">{error}</p>
        <p className="text-gray-500 text-[13px] text-center">
          Confirm Stripe publishable + secret keys are from the same live account, then restart
          the app / rebuild the site.
        </p>
      </div>
    );
  }

  if (!clientSecret || !stripePromise || !elementsOptions) {
    return null;
  }

  return (
    <Elements stripe={stripePromise} options={elementsOptions} key={clientSecret}>
      <PaymentForm
        disabled={disabled}
        beforeSubmit={beforeSubmit}
        onSuccess={onSuccess}
        onError={onError}
        onCardComplete={onCardComplete}
      />
    </Elements>
  );
}
