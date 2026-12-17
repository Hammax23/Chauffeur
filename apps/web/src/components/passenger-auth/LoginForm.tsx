"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { safeAuthNextPath } from "@/lib/auth-next";
import AuthShell from "./AuthShell";
import { loginPassenger, saveSession } from "./api";
import SocialButtons, { Divider } from "./SocialButtons";
import { Checkbox, ErrorText, Field, Heading, Submit } from "./ui";

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = useMemo(
    () => safeAuthNextPath(searchParams.get("next"), "/account"),
    [searchParams]
  );
  const registerHref =
    nextPath !== "/account"
      ? `/register?next=${encodeURIComponent(nextPath)}`
      : "/register";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    // Same API as mobile loginCustomer → /api/customer/auth/login
    const res = await loginPassenger({ email: email.trim(), password });
    if (res.success && res.token && res.customer) {
      saveSession(res.token, res.customer, remember);
      router.push(nextPath);
      return;
    }
    setBusy(false);
    // Reactivation is only offered in the app.
    setError(
      res.code === "ACCOUNT_DEACTIVATED"
        ? `${res.error} Use the SARJ app to reactivate it.`
        : res.error?.startsWith("Invalid")
          ? `${res.error}. Signed up with Google or Apple? Use the buttons below.`
          : res.error || "Sign in failed."
    );
  }

  return (
    <AuthShell
      footer={
        <>
          Don&apos;t have an account?{" "}
          <Link href={registerHref} className="font-bold text-[#8B6914] underline underline-offset-2">
            Register Here
          </Link>
        </>
      }
    >
      <Heading title="Welcome" accent="back" sub="Sign in to book your chauffeur" />

      <form onSubmit={signIn} className="space-y-2.5">
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={setEmail}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={setPassword}
          invalid={!!error}
        />
        <div className="flex items-start justify-between gap-3">
          <Checkbox checked={remember} onChange={setRemember}>
            Keep me signed in
          </Checkbox>
          <Link
            href="/forgot-password"
            className="text-[13px] font-semibold leading-5 text-[#8B6914] underline underline-offset-2"
          >
            Forgot password?
          </Link>
        </div>
        <ErrorText>{error}</ErrorText>
        <Submit busy={busy}>Sign In</Submit>
      </form>

      <Divider>or sign in with</Divider>
      <SocialButtons nextPath={nextPath} />
    </AuthShell>
  );
}
