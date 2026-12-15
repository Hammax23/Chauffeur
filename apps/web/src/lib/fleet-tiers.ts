import { fleetData, RESERVATION_EXCLUDED_VEHICLE_IDS } from "@/data/fleet";

/**
 * Website fleet list in the same order and with the same names as the
 * SARJ mobile app's "Select Vehicle" screen (apps/mobile/data/vehicle-tiers.ts).
 * Front-end only: it re-labels and re-orders whatever vehicles the page loaded.
 */
export const APP_CATEGORIES: { id: string; title: string; subtitle: string; from: string }[] = [
  { id: "only-black-sedan", title: "Black Sedan", subtitle: "Sedan only, no SUV swap.", from: "only-black-sedan" },
  { id: "black-sedan", title: "Premier Black Car", subtitle: "Sedan or SUV, whichever is available.", from: "cadillac-xts" },
  { id: "black-suv", title: "Premier SUV", subtitle: "Luxury SUV for up to 6.", from: "chevrolet-suburban" },
  { id: "exec-black-suv", title: "Executive SUV", subtitle: "High-rated chauffeurs, SUV class.", from: "exec-black-suv" },
  { id: "cadillac-escalade", title: "Cadillac Escalade", subtitle: "Escalade guaranteed, top-rated chauffeurs.", from: "cadillac-escalade" },
  { id: "exec-black-sedan", title: "Executive Sedan", subtitle: "High-rated chauffeurs, sedan class.", from: "exec-black-sedan" },
  { id: "xlarge-suv", title: "Extra Large SUV", subtitle: "Extra-large SUV for up to 7.", from: "gmc-yukon-xl" },
  { id: "electric-black-3", title: "Electric Car", subtitle: "Zero-emission vehicles.", from: "cadillac-lyric" },
  { id: "sarj-pet-3", title: "SARJ Pet", subtitle: "You and your pet welcome.", from: "sarj-pet-3" },
  { id: "mercedes-s-class", title: "Mercedes Benz S Class", subtitle: "S-Class guaranteed, top-rated chauffeurs.", from: "mercedes-s-class" },
  { id: "exec-sprinter-van-14", title: "Executive Sprinter", subtitle: "Group van for up to 14.", from: "sprinter-van" },
  { id: "exec-cadillac-escalade", title: "Executive Cadillac Escalade", subtitle: "Escalade with top-rated executive chauffeurs.", from: "exec-cadillac-escalade" },
];

/** Same display titles as mobile `TIER_DISPLAY_TITLES`. */
export function appTierTitle(tierId: string, fallback = ""): string {
  return APP_CATEGORIES.find((c) => c.id === tierId)?.title || fallback || tierId;
}

export function appTierSubtitle(tierId: string, fallback = ""): string {
  return APP_CATEGORIES.find((c) => c.id === tierId)?.subtitle || fallback;
}

type Base = { id: string; name: string; description?: string };

export function fleetInAppOrder<T extends Base>(vehicles: T[]): T[] {
  const find = (id: string) =>
    vehicles.find((v) => v.id === id) ?? (fleetData.find((v) => v.id === id) as unknown as T | undefined);
  const out: T[] = [];
  for (const t of APP_CATEGORIES) {
    const base = find(t.from);
    if (base) out.push({ ...base, imageUrl: (base as { imageUrl?: string }).imageUrl ?? (base as { image?: string }).image, id: t.id, name: t.title, description: t.subtitle });
  }
  return out.length ? out : vehicles;
}

/** Website vehicle id -> the app's tier id (same cars, same ids as the App Fleets admin). */
export const APP_TIER_ID_BY_VEHICLE: Record<string, string> = {
  "cadillac-xts": "black-sedan",
  "chevrolet-suburban": "black-suv",
  "gmc-yukon-xl": "xlarge-suv",
  "cadillac-lyric": "electric-black-3",
  "sprinter-van": "exec-sprinter-van-14",
};
export const vehicleIdForTier = (tierId: string) =>
  Object.entries(APP_TIER_ID_BY_VEHICLE).find(([, t]) => t === tierId)?.[0] ?? tierId;
export const appTierId = (vehicleId: string) => APP_TIER_ID_BY_VEHICLE[vehicleId] ?? vehicleId;

/** Reservation URL for a marketing fleet card (skips excluded vehicles like Sprinter). */
export function reservationHrefForTier(tierId: string): string {
  const id = vehicleIdForTier(tierId);
  if (RESERVATION_EXCLUDED_VEHICLE_IDS.has(id) || RESERVATION_EXCLUDED_VEHICLE_IDS.has(tierId)) {
    return "/reservation";
  }
  return `/reservation?vehicleId=${encodeURIComponent(id)}`;
}

/** Real vehicle id -> app tier title (same mapping the mobile app uses). */
const APP_NAME_BY_VEHICLE: Record<string, string> = {
  "cadillac-xts": "Premier Black Car",
  "chevrolet-suburban": "Premier SUV",
  "cadillac-escalade": "Cadillac Escalade",
  "gmc-yukon-xl": "Extra Large SUV",
  "cadillac-lyric": "Electric Car",
  "mercedes-s-class": "Mercedes Benz S Class",
  "sprinter-van": "Executive Sprinter",
  "exec-cadillac-escalade": "Executive Cadillac Escalade",
  "only-black-sedan": "Black Sedan",
  "exec-black-suv": "Executive SUV",
  "exec-black-sedan": "Executive Sedan",
  "sarj-pet-3": "SARJ Pet",
};
const APP_ORDER = APP_CATEGORIES.map((c) => c.from);

/** Sort by app order (others last), keeping every id and record unchanged. */
export const NOT_IN_APP_VEHICLE_IDS = new Set(["lexus-es", "volvo-s90", "lincoln-navigator"]);

export function sortLikeApp<T extends { id: string }>(list: T[]): T[] {
  // Only the 12 app vehicles are listed; anything else (old or extra vehicles) is hidden.
  list = list.filter((v) => APP_ORDER.includes(v.id) && !NOT_IN_APP_VEHICLE_IDS.has(v.id));
  const rank = (id: string) => {
    const i = APP_ORDER.indexOf(id);
    return i === -1 ? APP_ORDER.length : i;
  };
  return [...list].sort((a, b) => rank(a.id) - rank(b.id));
}

/** For booking forms and quotes: app order and app names, real ids kept so pricing and bookings still work. */
export function bookingFleetLikeApp<T extends { id: string; name: string; dropdownName?: string }>(list: T[]): T[] {
  return sortLikeApp(list).map((v) => {
    const title = APP_NAME_BY_VEHICLE[v.id];
    return title ? { ...v, name: title, ...("dropdownName" in v ? { dropdownName: title.toUpperCase() } : {}) } : v;
  });
}

/** Real vehicle ids that back an app category: these cannot be deleted from admin. */
export const PROTECTED_VEHICLE_IDS = new Set(Object.keys(APP_NAME_BY_VEHICLE));

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Accepts a vehicle id, an app tier id, or a vehicle name (e.g. "premier-suv") and returns the website vehicle id. */
export function resolveVehicleParam(param: string, fleet: { id: string; name: string }[]): string | null {
  const p = slug(param);
  if (!p) return null;
  const direct = fleet.find((v) => slug(v.id) === p);
  if (direct) return direct.id;
  const viaTier = vehicleIdForTier(p);
  const tier = fleet.find((v) => v.id === viaTier);
  if (tier) return tier.id;
  const byName = fleet.find((v) => slug(v.name) === p);
  return byName ? byName.id : null;
}
