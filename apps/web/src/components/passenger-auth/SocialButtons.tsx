"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  loginPassengerWithApple,
  loginPassengerWithGoogle,
  saveSession,
  type AuthResponse,
} from "./api";
import { ErrorText } from "./ui";

/** Same Web client ID the mobile app / oauth route already accept. */
const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
  "339504428086-ii7547k8d5fn33rnotbn2al49b7j7mvq.apps.googleusercontent.com";

/**
 * Apple Sign in on the web needs a Services ID (not the iOS bundle id).
 * Create it in Apple Developer → Identifiers → Services IDs, then set:
 *   NEXT_PUBLIC_APPLE_SERVICES_ID=…
 *   APPLE_CLIENT_IDS=…,com.sarjworldwide.chauffeur,<services-id>
 */
const APPLE_SERVICES_ID = (process.env.NEXT_PUBLIC_APPLE_SERVICES_ID || "").trim();

const PILL =
  "flex h-12 w-full items-center justify-center gap-2.5 rounded-full border border-[#1C1C1E]/25 bg-white text-base font-bold text-[#1C1C1E] transition-colors hover:border-[#1C1C1E] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A68B5B] disabled:cursor-not-allowed disabled:opacity-60";
const GOOGLE_SRC = "https://accounts.google.com/gsi/client";
const APPLE_SRC =
  "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js";

type GoogleId = {
  initialize: (config: {
    client_id: string;
    callback: (r: { credential?: string }) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    use_fedcm_for_prompt?: boolean;
  }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
  prompt: (cb?: (n: { isNotDisplayed: () => boolean; isSkippedMoment: () => boolean; getNotDisplayedReason?: () => string }) => void) => void;
  cancel: () => void;
};
type AppleId = {
  init: (config: Record<string, unknown>) => void;
  signIn: () => Promise<{
    authorization?: { id_token?: string };
    user?: { name?: { firstName?: string; lastName?: string } };
  }>;
};
declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleId } };
    AppleID?: { auth: AppleId };
  }
}

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (script?.dataset.loaded === "1") return resolve();
    if (!script) {
      script = document.createElement("script");
      script.src = src;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", () => {
      script!.dataset.loaded = "1";
      resolve();
    });
    script.addEventListener("error", () => reject(new Error(`Failed to load ${src}`)));
  });
}

export default function SocialButtons({ nextPath = "/account" }: { nextPath?: string }) {
  const router = useRouter();
  const googleHostRef = useRef<HTMLDivElement>(null);
  const googleReady = useRef(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"google" | "apple" | null>(null);
  const [googleOk, setGoogleOk] = useState(false);
  const afterAuthPath = nextPath || "/account";

  const finish = useCallback(
    (res: AuthResponse) => {
      setBusy(null);
      if (res.success && res.token && res.customer) {
        saveSession(res.token, res.customer);
        router.push(afterAuthPath);
        return;
      }
      setError(res.error || "Sign in failed.");
    },
    [router, afterAuthPath]
  );
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const mountGoogleButton = useCallback(() => {
    const id = window.google?.accounts?.id;
    const holder = googleHostRef.current;
    if (!id || !holder) return false;
    const width = Math.max(Math.floor(holder.getBoundingClientRect().width) || 320, 240);
    holder.replaceChildren();
    id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: async ({ credential }) => {
        if (!credential) {
          setBusy(null);
          setError("Google did not return a sign-in token.");
          return;
        }
        setBusy("google");
        setError("");
        finishRef.current(await loginPassengerWithGoogle(credential));
      },
      auto_select: false,
      cancel_on_tap_outside: true,
      use_fedcm_for_prompt: false,
    });
    id.renderButton(holder, {
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "pill",
      logo_alignment: "left",
      width,
    });
    googleReady.current = true;
    setGoogleOk(true);
    return true;
  }, []);

  useEffect(() => {
    let gone = false;
    loadScript(GOOGLE_SRC)
      .then(() => {
        if (gone) return;
        if (!mountGoogleButton()) setError("Google sign-in could not load.");
      })
      .catch(() => {
        if (!gone) setError("Google sign-in could not load. Check your connection and try again.");
      });

    if (APPLE_SERVICES_ID) {
      loadScript(APPLE_SRC).catch(() => {});
    }

    const onResize = () => {
      if (googleReady.current) mountGoogleButton();
    };
    window.addEventListener("resize", onResize);
    return () => {
      gone = true;
      window.removeEventListener("resize", onResize);
    };
  }, [mountGoogleButton]);

  async function googleSignIn() {
    setError("");
    setBusy("google");
    try {
      await loadScript(GOOGLE_SRC);
      const id = window.google?.accounts?.id;
      if (!id) {
        setBusy(null);
        return setError("Google sign-in could not load.");
      }
      id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async ({ credential }) => {
          if (!credential) {
            setBusy(null);
            setError("Google did not return a sign-in token.");
            return;
          }
          finishRef.current(await loginPassengerWithGoogle(credential));
        },
        auto_select: false,
        cancel_on_tap_outside: true,
        // FedCM often blocks custom UIs; prompt() is more reliable after a user click.
        use_fedcm_for_prompt: false,
      });
      id.prompt((notification) => {
        if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
          setBusy(null);
          const reason =
            typeof notification.getNotDisplayedReason === "function"
              ? notification.getNotDisplayedReason()
              : "";
          setError(
            reason === "origin_mismatch" || reason === "invalid_client"
              ? "Google origin mismatch. Add this site URL under Authorized JavaScript origins."
              : "Google sign-in was blocked. Allow popups/cookies for this site and try again."
          );
        }
      });
    } catch {
      setBusy(null);
      setError("Google sign-in failed.");
    }
  }

  async function apple() {
    setError("");
    if (!APPLE_SERVICES_ID) {
      return setError(
        "Apple sign-in isn’t set up for the website yet. Add NEXT_PUBLIC_APPLE_SERVICES_ID (Apple Services ID) and restart the server."
      );
    }
    setBusy("apple");
    try {
      await loadScript(APPLE_SRC);
      const auth = window.AppleID?.auth;
      if (!auth) {
        setBusy(null);
        return setError("Apple sign-in could not load.");
      }
      // Must match an Apple Services ID Return URL (login + register both allowed).
      const path = window.location.pathname.startsWith("/register")
        ? "/register"
        : "/login";
      auth.init({
        clientId: APPLE_SERVICES_ID,
        scope: "name email",
        redirectURI: `${window.location.origin}${path}`,
        usePopup: true,
      });
      const res = await auth.signIn();
      const identityToken = res.authorization?.id_token;
      if (!identityToken) {
        setBusy(null);
        return setError("Apple did not return a sign-in token.");
      }
      const name = res.user?.name;
      finish(
        await loginPassengerWithApple({
          identityToken,
          fullName: name && {
            givenName: name.firstName,
            familyName: name.lastName,
          },
        })
      );
    } catch (e) {
      setBusy(null);
      if ((e as { error?: string })?.error !== "popup_closed_by_user") {
        setError("Apple sign-in failed. Check Services ID, return URL, and domain in Apple Developer.");
      }
    }
  }

  return (
    <div>
      <div className="space-y-2.5">
        <div className="relative h-12 overflow-hidden rounded-full">
          {/* Always-clickable branded button. Invisible GIS layer only captures clicks where Google’s iframe actually sits. */}
          <button
            type="button"
            disabled={busy === "google"}
            onClick={() => void googleSignIn()}
            className={PILL}
            aria-label="Continue with Google"
          >
            <svg aria-hidden viewBox="0 0 48 48" className="h-5 w-5">
              <path
                fill="#EA4335"
                d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"
              />
              <path
                fill="#FBBC05"
                d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"
              />
            </svg>
            {busy === "google" ? "Signing in…" : "Continue with Google"}
          </button>
          <div
            ref={googleHostRef}
            className={`absolute inset-0 z-10 overflow-hidden opacity-[0.02] pointer-events-none [&_iframe]:!pointer-events-auto [&_div]:!pointer-events-auto [&_iframe]:!h-full [&_div]:!h-full [&_div]:!w-full ${
              googleOk ? "" : "invisible"
            }`}
            aria-hidden
          />
        </div>

        <button
          type="button"
          onClick={apple}
          disabled={busy === "apple"}
          className={PILL}
          aria-label="Continue with Apple"
        >
          <svg aria-hidden viewBox="0 0 384 512" className="h-5 w-4 fill-current">
            <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
          </svg>
          {busy === "apple" ? "Signing in…" : "Continue with Apple"}
        </button>
      </div>
      {error && (
        <div className="mt-2">
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </div>
  );
}

export function Divider({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3.5 text-xs text-[#6B6660]">
      <span aria-hidden className="h-px flex-1 bg-[#E5E0D5]" />
      {children}
      <span aria-hidden className="h-px flex-1 bg-[#E5E0D5]" />
    </div>
  );
}
