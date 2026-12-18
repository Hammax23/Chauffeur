"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { validatePassword } from "@/lib/password-policy";
import {
  formatAuthPhoneDisplay,
  formatAuthPhoneE164,
  isAuthPhoneReady,
  validateAuthPhone,
} from "@/lib/phone-us-ca";
import { normalizeReferralCode } from "@/lib/referral-code";
import { safeAuthNextPath } from "@/lib/auth-next";
import AuthShell from "./AuthShell";
import { SignedIn } from "./AccountGate";
import {
  checkPhoneAvailable,
  clearSession,
  registerPassenger,
  saveSession,
  sendPhoneOtp,
  verifyPhoneOtp,
} from "./api";
import SocialButtons, { Divider } from "./SocialButtons";
import {
  Checkbox,
  CodeInput,
  ErrorText,
  Field,
  Heading,
  PasswordRules,
  Resend,
  StepLabel,
  Submit,
  textButton,
  useCountdown,
} from "./ui";

type Step = "phone" | "otp" | "details" | "done";
type PhoneCheck = "idle" | "checking" | "available" | "taken" | "invalid";

const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;

export default function RegisterFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeAuthNextPath(searchParams.get("next"), "/account");
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [phoneCheck, setPhoneCheck] = useState<PhoneCheck>("idle");
  const [phoneCheckMsg, setPhoneCheckMsg] = useState("");
  const phoneCheckSeq = useRef(0);

  const [code, setCode] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [wait, setWait] = useCountdown();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [agreed, setAgreed] = useState(false);

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const verifyingRef = useRef(false);

  useEffect(() => {
    const fromUrl =
      searchParams.get("ref") ||
      searchParams.get("code") ||
      searchParams.get("referral") ||
      "";
    const normalized = normalizeReferralCode(fromUrl);
    if (normalized) setReferralCode(normalized);
  }, [searchParams]);

  useEffect(() => {
    if (!isAuthPhoneReady(phone)) {
      setPhoneCheck("idle");
      setPhoneCheckMsg("");
      return;
    }
    const formatError = validateAuthPhone(phone);
    if (formatError) {
      setPhoneCheck("invalid");
      setPhoneCheckMsg(formatError);
      return;
    }
    const e164 = formatAuthPhoneE164(phone);
    if (!e164) {
      setPhoneCheck("invalid");
      setPhoneCheckMsg("Enter a valid phone number.");
      return;
    }

    const seq = ++phoneCheckSeq.current;
    setPhoneCheck("checking");
    setPhoneCheckMsg("Checking phone number…");

    const timer = window.setTimeout(async () => {
      const res = await checkPhoneAvailable(e164);
      if (seq !== phoneCheckSeq.current) return;
      if (res.success && res.available) {
        setPhoneCheck("available");
        setPhoneCheckMsg("Phone number is available");
        return;
      }
      if (res.success && res.available === false) {
        setPhoneCheck("taken");
        setPhoneCheckMsg(res.error || "This phone number is already registered.");
        return;
      }
      setPhoneCheck("idle");
      setPhoneCheckMsg("");
    }, 450);

    return () => window.clearTimeout(timer);
  }, [phone]);

  function go(next: Step) {
    setError("");
    setStep(next);
  }

  function onBack() {
    if (step === "otp") {
      setCode("");
      go("phone");
      return;
    }
    if (step === "details") {
      go("otp");
      return;
    }
    router.push("/");
  }

  async function continuePhone(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const phoneError = validateAuthPhone(phone);
    if (phoneError) return setError(phoneError);
    const e164 = formatAuthPhoneE164(phone);
    if (!e164) return setError("Enter a valid phone number.");
    if (phoneCheck === "taken") {
      return setError("This phone number is already registered. Please sign in.");
    }
    if (phoneCheck === "checking") {
      return setError("Still checking if this phone number is available.");
    }

    setBusy(true);
    const res = await sendPhoneOtp(e164);
    setBusy(false);
    if (!res.success) return setError(res.error || "Unable to send verification code.");
    setCode("");
    setVerificationToken("");
    setWait(RESEND_SECONDS);
    go("otp");
  }

  async function verifyOtp(codeOverride?: string) {
    const value = (codeOverride ?? code).trim();
    setError("");
    if (value.length !== OTP_LENGTH) {
      return setError(`Enter the ${OTP_LENGTH}-digit code.`);
    }
    if (verifyingRef.current) return;
    const e164 = formatAuthPhoneE164(phone);
    if (!e164) return setError("Invalid phone number.");

    verifyingRef.current = true;
    setBusy(true);
    const res = await verifyPhoneOtp(e164, value);
    setBusy(false);
    verifyingRef.current = false;
    if (!res.success || !res.phoneVerificationToken) {
      return setError(res.error || "Invalid code. Please try again.");
    }
    setVerificationToken(res.phoneVerificationToken);
    go("details");
  }

  // Same as app: auto-verify once all 6 digits are entered / pasted.
  useEffect(() => {
    if (step !== "otp" || code.length !== OTP_LENGTH || verificationToken) return;
    void verifyOtp(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when code completes
  }, [code, step]);

  async function resendCode() {
    const e164 = formatAuthPhoneE164(phone);
    if (!e164) return setError("Invalid phone number.");
    setBusy(true);
    setError("");
    const res = await sendPhoneOtp(e164);
    setBusy(false);
    if (!res.success) return setError(res.error || "Unable to resend code.");
    setCode("");
    setWait(RESEND_SECONDS);
  }

  async function createAccount(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!firstName.trim() || !lastName.trim() || !email.trim() || !password || !confirm) {
      return setError("Please fill in all required fields.");
    }
    if (!agreed) {
      return setError("Please agree to the Terms of Service and Privacy Policy.");
    }
    if (!verificationToken) {
      setError("Please verify your phone number first.");
      go("phone");
      return;
    }
    const e164 = formatAuthPhoneE164(phone);
    if (!e164) {
      setError("Enter a valid phone number.");
      go("phone");
      return;
    }
    const passwordError = validatePassword(password);
    if (passwordError) return setError(passwordError);
    if (password !== confirm) return setError("Passwords do not match.");

    setBusy(true);
    const invite = normalizeReferralCode(referralCode) || undefined;
    const res = await registerPassenger({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      phone: e164,
      password,
      city: city.trim() || undefined,
      phoneVerificationToken: verificationToken,
      referralCode: invite,
    });
    setBusy(false);
    if (!res.success || !res.token || !res.customer) {
      return setError(res.error || "Registration failed.");
    }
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
          router.push(nextPath);
        }}
        continueHref={nextPath}
      />
    );
  }

  const loginHref =
    nextPath !== "/account" ? `/login?next=${encodeURIComponent(nextPath)}` : "/login";

  return (
    <AuthShell
      onBack={onBack}
      footer={
        <>
          Already have an account?{" "}
          <Link href={loginHref} className="font-bold text-[#8B6914] underline underline-offset-2">
            Sign In
          </Link>
        </>
      }
    >
      {step === "phone" ? (
        <>
          <StepLabel step={1} name="Phone" />
          <Heading
            title="Enter your"
            accent="mobile number"
            sub="We’ll text you a verification code."
          />
          <form onSubmit={continuePhone} className="space-y-2.5">
            <Field
              label="Phone number"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              required
              value={phone}
              onChange={(v) => {
                setPhone(v);
                setVerificationToken("");
              }}
              invalid={phoneCheck === "taken" || phoneCheck === "invalid"}
            />
            {phoneCheckMsg ? (
              <p
                className={`text-center text-[13px] leading-5 ${
                  phoneCheck === "available"
                    ? "text-[#1E6B45]"
                    : phoneCheck === "taken" || phoneCheck === "invalid"
                      ? "text-[#B3261E]"
                      : "text-[#6B6660]"
                }`}
              >
                {phoneCheckMsg}
              </p>
            ) : null}
            <ErrorText>{error}</ErrorText>
            <Submit
              busy={busy}
              disabled={
                !isAuthPhoneReady(phone) ||
                phoneCheck === "taken" ||
                phoneCheck === "checking"
              }
            >
              Continue
            </Submit>
          </form>
          <Divider>or continue with</Divider>
          <SocialButtons nextPath={nextPath} />
        </>
      ) : null}

      {step === "otp" ? (
        <>
          <StepLabel step={2} name="Verify" />
          <Heading
            title="Enter the"
            accent="code"
            sub={
              <>
                Enter the {OTP_LENGTH}-digit code sent to
                <br />
                {formatAuthPhoneDisplay(phone)} ·{" "}
                <button type="button" className={`${textButton} font-bold`} onClick={() => go("phone")}>
                  Change phone number
                </button>
              </>
            }
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verifyOtp();
            }}
            className="space-y-5"
          >
            <CodeInput label={`${OTP_LENGTH}-digit verification code`} value={code} onChange={setCode} />
            <ErrorText>{error}</ErrorText>
            <Submit busy={busy} disabled={code.length !== OTP_LENGTH}>
              Next
            </Submit>
            <Resend left={wait} busy={busy} onResend={resendCode} />
          </form>
        </>
      ) : null}

      {step === "details" ? (
        <>
          <StepLabel step={3} name="Details" />
          <Heading
            title="Create your"
            accent="account"
            sub={
              <>
                Verified {formatAuthPhoneDisplay(phone)} ·{" "}
                <button type="button" className={`${textButton} font-bold`} onClick={() => go("phone")}>
                  Change
                </button>
              </>
            }
          />
          <form onSubmit={createAccount} className="space-y-2.5">
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="First name"
                autoComplete="given-name"
                required
                pattern=".*\S.*"
                value={firstName}
                onChange={setFirstName}
              />
              <Field
                label="Last name"
                autoComplete="family-name"
                required
                pattern=".*\S.*"
                value={lastName}
                onChange={setLastName}
              />
            </div>
            <Field
              label="Email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={setEmail}
            />
            <Field
              label="City (optional)"
              autoComplete="address-level2"
              value={city}
              onChange={setCity}
            />
            <Field
              label="Invite code (optional)"
              autoComplete="off"
              value={referralCode}
              onChange={(v) => setReferralCode(normalizeReferralCode(v))}
            />
            <Field
              label="Password"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={setPassword}
            />
            <Field
              label="Confirm password"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={setConfirm}
            />
            <PasswordRules password={password} confirm={confirm} />
            <Checkbox checked={agreed} onChange={setAgreed}>
              I agree to the{" "}
              <Link href="/terms-of-service" target="_blank" className="font-semibold text-[#8B6914] underline">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/privacy-policy" target="_blank" className="font-semibold text-[#8B6914] underline">
                Privacy Policy
              </Link>
            </Checkbox>
            <ErrorText>{error}</ErrorText>
            <Submit busy={busy}>Register</Submit>
          </form>
        </>
      ) : null}
    </AuthShell>
  );
}
