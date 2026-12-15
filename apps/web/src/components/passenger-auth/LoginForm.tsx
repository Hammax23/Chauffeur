"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthShell from "./AuthShell";
import { postAuth, saveSession } from "./api";
import SocialButtons, { Divider } from "./SocialButtons";
import { Checkbox, ErrorText, Field, Heading, Submit } from "./ui";

export default function LoginForm() {
  const router = useRouter();
  const [who, setWho] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const res = await postAuth(
      "login",
      who.includes("@") ? { email: who.trim(), password } : { phone: who.trim(), password }
    );
    if (res.success && res.token && res.customer) {
      saveSession(res.token, res.customer, remember);
      router.push("/account");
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
          New to SARJ?{" "}
          <Link href="/register" className="font-bold text-[#8B6914] underline underline-offset-2">
            Create an account
          </Link>
        </>
      }
    >
      <Heading title="Welcome" accent="back" sub="Sign in to book and manage your rides." />

      <form onSubmit={signIn} className="space-y-2.5">
        <Field label="Email or mobile number" autoComplete="username" required value={who} onChange={setWho} />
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
          <Link href="/forgot-password" className="text-[13px] font-semibold leading-5 text-[#8B6914] underline underline-offset-2">
            Forgot password?
          </Link>
        </div>
        <ErrorText>{error}</ErrorText>
        <Submit busy={busy}>Sign in</Submit>
      </form>

      <Divider>or sign in with</Divider>
      <SocialButtons />
    </AuthShell>
  );
}
