"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthShell from "./AuthShell";
import { SignedIn } from "./AccountGate";
import { clearSession, postAuth, saveSession } from "./api";
import SocialButtons, { Divider } from "./SocialButtons";
import { Checkbox, CodeInput, ErrorText, Field, Heading, Resend, StepLabel, Submit, textButton, useCountdown } from "./ui";

type Step = "details" | "verify" | "done";

export default function RegisterFlow() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("details");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [code, setCode] = useState("");
  const [codeSentTo, setCodeSentTo] = useState("");
  const [verified, setVerified] = useState<{ phone: string; token: string } | null>(null);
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
    const res = await postAuth("send-phone-otp", { phone });
    setBusy(false);
    if (!res.success) {
      setError(res.error || "Unable to send the code.");
      return false;
    }
    setCodeSentTo(phone);
    setCode("");
    setVerified(null);
    setWait(30);
    return true;
  }

  async function submitDetails(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (!agreed) return setError("Agree to the Terms and Privacy Policy to continue.");
    // Coming back with the same number: the code already sent is still good.
    if (phone === codeSentTo || (await sendCode())) go("verify");
  }

  async function createAccount(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    // A code can only be used once, so keep the proof in case account creation needs a retry.
    let proof = verified?.phone === phone ? verified.token : "";
    if (!proof) {
      const check = await postAuth("verify-phone-otp", { phone, otp: code });
      if (!check.success || !check.phoneVerificationToken) {
        setBusy(false);
        return setError(check.error || "Verification failed.");
      }
      proof = check.phoneVerificationToken;
      setVerified({ phone, token: proof });
    }
    const res = await postAuth("register", {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      phone,
      password,
      source: "web",
      phoneVerificationToken: proof,
    });
    setBusy(false);
    if (!res.success || !res.token || !res.customer) return setError(res.error || "Registration failed.");
    saveSession(res.token, res.customer);
    go("done");
  }

  if (step === "done") {
    return (
      <SignedIn
        isNew
        firstName={firstName.trim()}
        onSignOut={() => {
          clearSession();
          router.push("/account");
        }}
      />
    );
  }

  return (
    <AuthShell
      onBack={step === "verify" ? () => go("details") : () => router.push("/account")}
      footer={
        <>
          Have an account?{" "}
          <Link href="/login" className="font-bold text-[#8B6914] underline underline-offset-2">
            Sign in
          </Link>
        </>
      }
    >
      {step === "details" ? (
        <>
          <Heading title="Create" accent="account" />
          <form key="details" onSubmit={submitDetails} className="space-y-2.5">
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name" autoComplete="given-name" required pattern=".*\S.*" value={firstName} onChange={setFirstName} />
              <Field label="Last name" autoComplete="family-name" required pattern=".*\S.*" value={lastName} onChange={setLastName} />
            </div>
            <Field label="Email address" type="email" autoComplete="email" required value={email} onChange={setEmail} />
            <Field
              label="Mobile number (+1)"
              type="tel"
              autoComplete="tel"
              required
              value={phone}
              onChange={setPhone}
            />
            <Field label="Create password (8+ characters)" type="password" autoComplete="new-password" required value={password} onChange={setPassword} />
            <Checkbox checked={agreed} onChange={setAgreed}>
              I agree to the SARJ{" "}
              <Link href="/terms-of-service" target="_blank" className="font-semibold text-[#8B6914] underline">
                Terms
              </Link>{" "}
              and{" "}
              <Link href="/privacy-policy" target="_blank" className="font-semibold text-[#8B6914] underline">
                Privacy Policy
              </Link>
            </Checkbox>
            <ErrorText>{error}</ErrorText>
            <Submit busy={busy}>Create account</Submit>
          </form>
          <Divider>or sign up with</Divider>
          <SocialButtons />
        </>
      ) : (
        <>
          <StepLabel step={2} name="Verify phone" />
          <Heading
            title="Verify your"
            accent="phone"
            sub={
              <>
                Enter the 6-digit code we texted to
                <br />
                {phone} ·{" "}
                <button type="button" className={`${textButton} font-bold`} onClick={() => go("details")}>
                  Edit number
                </button>
              </>
            }
          />
          <form key="verify" onSubmit={createAccount} className="space-y-5">
            <CodeInput label="6-digit verification code" value={code} onChange={setCode} />
            <ErrorText>{error}</ErrorText>
            <Submit busy={busy} disabled={code.length !== 6}>
              Verify number
            </Submit>
            <Resend left={wait} busy={busy} onResend={sendCode} />
          </form>
        </>
      )}
    </AuthShell>
  );
}
