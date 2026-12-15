import { useEffect, useState } from "react";

/** Browser side of the existing `/api/customer/auth/*` routes (the same ones the mobile app uses). */

export type PassengerSession = {
  token: string;
  customer: { id: string; firstName: string; lastName: string; email: string };
};

const SESSION_KEY = "sarj.passenger";
/** Fired when this tab signs in or out, so the header can redraw. */
const SESSION_EVENT = "sarj:session";

export function readSession(): PassengerSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY) || window.sessionStorage.getItem(SESSION_KEY);
    const parsed = JSON.parse(raw || "null");
    return parsed?.token && parsed?.customer ? (parsed as PassengerSession) : null;
  } catch {
    return null;
  }
}

/** `remember` false keeps the sign-in only until the browser tab is closed. */
export function saveSession(token: string, customer: PassengerSession["customer"], remember = true) {
  const { id, firstName, lastName, email } = customer;
  forget();
  (remember ? window.localStorage : window.sessionStorage).setItem(
    SESSION_KEY,
    JSON.stringify({ token, customer: { id, firstName, lastName, email } })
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
export function updateSessionCustomer(customer: PassengerSession["customer"]) {
  const session = readSession();
  if (!session) return;
  saveSession(session.token, customer, !!window.localStorage.getItem(SESSION_KEY));
}

/** `undefined` until the browser has been asked, `null` when signed out. */
export function useSession() {
  const [session, setSession] = useState<PassengerSession | null | undefined>(undefined);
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
  customer?: PassengerSession["customer"];
  phone?: string;
  phoneVerificationToken?: string;
  sessionId?: string;
  resetToken?: string;
};

export async function postAuth(path: string, body: unknown): Promise<AuthResponse> {
  try {
    const res = await fetch(`/api/customer/auth/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as AuthResponse;
    if (res.ok && data.success) return data;
    return { ...data, success: false, error: data.error || "Something went wrong. Please try again." };
  } catch {
    return { success: false, error: "Connection problem. Check your internet and try again." };
  }
}

/** Calls a signed-in `/api/customer/*` route. A rejected token signs the passenger out. */
export async function customerFetch<T = Record<string, unknown>>(
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<T & { success?: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/customer/${path}`, {
      method: init.method || "GET",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${readSession()?.token || ""}` },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    if (res.status === 401) clearSession();
    const data = await res.json();
    if (res.ok && data.success) return data;
    return { ...data, success: false, error: data.error || "Something went wrong. Please try again." };
  } catch {
    return { success: false, error: "Connection problem. Check your internet and try again." } as T & {
      success: boolean;
      error: string;
    };
  }
}
