"use client";

import Link from "next/link";
import { useState } from "react";
import AuthShell from "./AuthShell";
import { requestPasswordReset, resetPassword, verifyResetOtp } from "./api";
import { CodeInput, ErrorText, Field, Heading, PasswordRules, primaryButton, Resend, Submit, useCountdown } from "./ui";

type Step = "request" | "code" | "password" | "done";

export default function ForgotPasswordFlow() {
  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useCountdown();

  function go(next: Step) {
    setError("");
    setStep(next);
  }

  async function sendCode() {
    setError("");
    setBusy(true);
    const res = await requestPasswordReset(email.trim());
    setBusy(false);
    if (!res.success || !res.sessionId) return setError(res.error || "Unable to send the code.");
    setSessionId(res.sessionId);
    setCode("");
    setWait(30);
    setStep("code");
  }

  async function checkCode(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const res = await verifyResetOtp(sessionId, code);
    setBusy(false);
    if (!res.success || !res.resetToken) return setError(res.error || "Verification failed.");
    setResetToken(res.resetToken);
    go("password");
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setError("");
    setBusy(true);
    const res = await resetPassword(resetToken, password);
    setBusy(false);
    if (!res.success) return setError(res.error || "Failed to reset password.");
    go("done");
  }

  const back =
    step === "code"
      ? () => go("request")
      : step === "password"
        ? () => go("code")
        : undefined;

  return (
    <AuthShell
      onBack={back}
      footer={
        <>
          New to SARJ?{" "}
          <Link href="/register" className="font-bold text-[#8B6914] underline underline-offset-2">
            Create an account
          </Link>
        </>
      }
    >
      {step === "request" && (
        <>
          <Heading title="Reset your" accent="password" sub="Enter the email linked to your SARJ account and we’ll send you a reset code." />
          <form
            key="request"
            onSubmit={(e) => {
              e.preventDefault();
              void sendCode();
            }}
            className="space-y-3"
          >
            <Field label="Email address" type="email" autoComplete="email" required value={email} onChange={setEmail} invalid={!!error} />
            <ErrorText>{error}</ErrorText>
            <Submit busy={busy}>Send reset code</Submit>
          </form>
        </>
      )}

      {step === "code" && (
        <>
          <Heading title="Check your" accent="email" sub={`Enter the code we sent to ${email.trim()}`} />
          <form key="code" onSubmit={checkCode} className="space-y-3">
            <CodeInput label="6-digit reset code" value={code} onChange={setCode} />
            <ErrorText>{error}</ErrorText>
            <Submit busy={busy} disabled={code.length !== 6}>
              Continue
            </Submit>
            <Resend left={wait} busy={busy} onResend={sendCode} />
          </form>
        </>
      )}

      {step === "password" && (
        <>
          <Heading title="Create a new" accent="password" sub="At least 8 characters." />
          <form key="password" onSubmit={savePassword} className="space-y-3" noValidate>
            <Field label="New password" type="password" autoComplete="new-password" value={password} onChange={setPassword} />
            <Field label="Confirm new password" type="password" autoComplete="new-password" value={confirm} onChange={setConfirm} />
            <PasswordRules password={password} confirm={confirm} />
            <ErrorText>{error}</ErrorText>
            <Submit busy={busy}>Reset password</Submit>
          </form>
        </>
      )}

      {step === "done" ? (
        <>
          <Heading title="Password" accent="updated" sub="You can sign in with your new password now." />
          <Link href="/login" className={primaryButton}>
            Sign in
          </Link>
        </>
      ) : (
        <>
          {/* Matches OTP_EXPIRY_MINUTES in lib/customer-otp.ts. */}
          {step !== "password" && (
            <p className="mt-6 text-center text-[13px] text-[#6B6660]">For your security, the code expires in 1 minute.</p>
          )}
          <p className="mt-5 text-center text-sm text-[#6B6660]">
            Remembered it?{" "}
            <Link href="/login" className="font-semibold text-[#8B6914] underline underline-offset-2">
              Back to sign in
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}
