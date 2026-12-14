/** Personal vs business booking. Null = not recorded (older and app bookings). */
export const TRIP_PURPOSES = [
  { value: "PERSONAL", label: "Personal" },
  { value: "BUSINESS", label: "Business" },
] as const;

export type TripPurpose = (typeof TRIP_PURPOSES)[number]["value"];

export function normalizeTripPurpose(value: unknown): TripPurpose | null {
  const v = String(value || "").trim().toUpperCase();
  return v === "PERSONAL" || v === "BUSINESS" ? v : null;
}

export function tripPurposeLabel(value: unknown): string {
  const v = normalizeTripPurpose(value);
  return TRIP_PURPOSES.find((p) => p.value === v)?.label ?? "";
}
