import { useEffect, useState } from "react";

/**
 * Web passenger auth — same backend as the mobile app:
 *   `/api/customer/auth/*`  (login, register, oauth, OTP, password reset)
 *   `/api/customer/*`       (signed-in profile, rides, etc.)
 *
 * Mobile mirrors: loginCustomer, registerCustomer, loginCustomerWithGoogle, …
 */

export type PassengerCustomer = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  city?: string | null;
  photo?: string | null;
};

export type PassengerSession = {
  token: string;
  customer: PassengerCustomer;
};

const SESSION_KEY = "sarj.passenger";
/** Fired when this tab signs in or out, so the header can redraw. */
const SESSION_EVENT = "sarj:session";

export function readSession(): PassengerSession | null {
  try {
    const raw =
      window.localStorage.getItem(SESSION_KEY) ||
      window.sessionStorage.getItem(SESSION_KEY);
    const parsed = JSON.parse(raw || "null");
    return parsed?.token && parsed?.customer ? (parsed as PassengerSession) : null;
  } catch {
    return null;
  }
}

function pickCustomer(customer: PassengerCustomer): PassengerCustomer {
  return {
    id: customer.id,
    firstName: customer.firstName,
    lastName: customer.lastName,
    email: customer.email,
    phone: customer.phone ?? null,
    city: customer.city ?? null,
    photo: customer.photo ?? null,
  };
}

/** `remember` false keeps the sign-in only until the browser tab is closed. */
export function saveSession(
  token: string,
  customer: PassengerCustomer,
  remember = true
) {
  forget();
  (remember ? window.localStorage : window.sessionStorage).setItem(
    SESSION_KEY,
    JSON.stringify({ token, customer: pickCustomer(customer) })
  );
  window.dispatchEvent(new Event(SESSION_EVENT));
}

function forget() {
  window.localStorage.removeItem(SESSION_KEY);
  window.sessionStorage.removeItem(SESSION_KEY);
}

export function clearSession() {
  forget();
  window.dispatchEvent(new Event(SESSION_EVENT));
}

/** Keeps the saved name current after the passenger edits their profile. */
export function updateSessionCustomer(customer: PassengerCustomer) {
  const session = readSession();
  if (!session) return;
  saveSession(
    session.token,
    customer,
    !!window.localStorage.getItem(SESSION_KEY)
  );
}

/** `undefined` until the browser has been asked, `null` when signed out. */
export function useSession() {
  const [session, setSession] = useState<
    PassengerSession | null | undefined
  >(undefined);
  useEffect(() => {
    const read = () => setSession(readSession());
    read();
    window.addEventListener(SESSION_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(SESSION_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return session;
}

export type AuthResponse = {
  success?: boolean;
  error?: string;
  code?: string;
  token?: string;
  customer?: PassengerCustomer;
  phone?: string;
  phoneVerificationToken?: string;
  sessionId?: string;
  resetToken?: string;
  canReactivate?: boolean;
  reactivatesUntil?: string | null;
  available?: boolean;
};

async function postAuth(
  path: string,
  body: unknown
): Promise<AuthResponse> {
  try {
    const res = await fetch(`/api/customer/auth/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as AuthResponse;
    if (res.ok && data.success) return data;
    return {
      ...data,
      success: false,
      error: data.error || "Something went wrong. Please try again.",
    };
  } catch {
    return {
      success: false,
      error: "Connection problem. Check your internet and try again.",
    };
  }
}

/** Same contract as mobile `loginCustomer` → POST /customer/auth/login */
export function loginPassenger(params: {
  email?: string;
  phone?: string;
  password: string;
}) {
  return postAuth("login", params);
}

/** Same contract as mobile `registerCustomer` → POST /customer/auth/register */
export function registerPassenger(params: {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  phoneVerificationToken: string;
  city?: string;
  referralCode?: string;
}) {
  return postAuth("register", { ...params, source: "web" });
}

/** Same as mobile `loginCustomerWithGoogle` → POST /customer/auth/oauth/google */
export function loginPassengerWithGoogle(idToken: string) {
  return postAuth("oauth/google", { idToken });
}

/** Same as mobile `loginCustomerWithApple` → POST /customer/auth/oauth/apple */
export function loginPassengerWithApple(params: {
  identityToken: string;
  fullName?: { givenName?: string | null; familyName?: string | null } | null;
}) {
  return postAuth("oauth/apple", params);
}

/** Same as mobile `checkPhoneAvailable` → POST /customer/auth/check-phone */
export function checkPhoneAvailable(phone: string) {
  return postAuth("check-phone", { phone });
}

export function sendPhoneOtp(phone: string) {
  return postAuth("send-phone-otp", { phone });
}

export function verifyPhoneOtp(phone: string, otp: string) {
  return postAuth("verify-phone-otp", { phone, otp });
}

export function requestPasswordReset(email: string) {
  return postAuth("forgot-password", { email });
}

export function verifyResetOtp(sessionId: string, otp: string) {
  return postAuth("verify-reset-otp", { sessionId, otp });
}

export function resetPassword(resetToken: string, newPassword: string) {
  return postAuth("reset-password", { resetToken, newPassword });
}

/** @deprecated Prefer named helpers above — kept for any leftover callers. */
export { postAuth };

/** Calls a signed-in `/api/customer/*` route. A rejected token signs the passenger out. */
export async function customerFetch<T = Record<string, unknown>>(
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<T & { success?: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/customer/${path}`, {
      method: init.method || "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${readSession()?.token || ""}`,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    if (res.status === 401) clearSession();
    const data = await res.json();
    if (res.ok && data.success) return data;
    return {
      ...data,
      success: false,
      error: data.error || "Something went wrong. Please try again.",
    };
  } catch {
    return {
      success: false,
      error: "Connection problem. Check your internet and try again.",
    } as T & {
      success: boolean;
      error: string;
    };
  }
}
