/**
 * Customer-facing place labels for Google Places results.
 * Airports/POIs often return a locality-only formatted_address (e.g. Pearson →
 * "Mississauga, ON L4V 1R9") which drops the recognizable name — prepend it.
 */

/** Drop trailing ", Canada" — SARJ bookings are Canada-local; country looks redundant. */
export function stripTrailingCountryLabel(address: string): string {
  return String(address || "")
    .replace(/\s*,\s*Canada\s*$/i, "")
    .replace(/\s+Canada\s*$/i, "")
    .trim();
}

function normalizeLoose(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function nameAlreadyInAddress(name: string, formatted: string): boolean {
  const n = normalizeLoose(name);
  const f = normalizeLoose(formatted);
  if (!n || !f) return false;
  if (f.startsWith(n) || f.includes(n)) return true;
  // Tolerate minor wording differences (Intl / International, Terminal 1, etc.)
  const tokens = n.split(" ").filter((t) => t.length > 2);
  if (tokens.length >= 2 && tokens.every((t) => f.includes(t))) return true;
  return false;
}

function isLandmarkPlace(name: string, types: string[]): boolean {
  if (types.some((t) =>
    [
      "airport",
      "establishment",
      "point_of_interest",
      "premise",
      "transit_station",
      "train_station",
      "bus_station",
      "subway_station",
      "light_rail_station",
      "lodging",
      "stadium",
      "shopping_mall",
      "university",
      "hospital",
    ].includes(t)
  )) {
    return true;
  }
  return /\b(airport|terminal|pearson|billy\s+bishop|trudeau|harbourfront)\b/i.test(name);
}

/** Locality / postal-only lines with no street number — e.g. "Mississauga, ON L4V 1R9, Canada". */
function looksLocalityOnly(formatted: string): boolean {
  const first = (formatted.split(",")[0] || "").trim();
  if (!first) return false;
  // Street lines usually start with a house number.
  if (/^\d/.test(first)) return false;
  return /^(mississauga|toronto|brampton|vaughan|markham|oakville|burlington|hamilton|ottawa|montreal|vancouver|calgary|edmonton|london|windsor|niagara|richmond hill|pickering|ajax|whitby|oshawa)\b/i.test(
    first
  );
}

export function composePlaceDisplayAddress(opts: {
  name?: string | null;
  formattedAddress?: string | null;
  types?: string[] | null;
  predictionMainText?: string | null;
  predictionDescription?: string | null;
}): string {
  const formatted = stripTrailingCountryLabel(opts.formattedAddress || "");
  const name = (opts.name || opts.predictionMainText || "").trim();
  const types = opts.types || [];
  const fallback = stripTrailingCountryLabel(
    opts.predictionDescription || formatted || name
  );

  if (!formatted && !name) return fallback;
  if (!name) return stripTrailingCountryLabel(formatted || fallback);
  if (!formatted) return name;

  if (nameAlreadyInAddress(name, formatted)) {
    return stripTrailingCountryLabel(formatted);
  }

  if (isLandmarkPlace(name, types) || looksLocalityOnly(formatted)) {
    return stripTrailingCountryLabel(`${name}, ${formatted}`);
  }

  return stripTrailingCountryLabel(formatted);
}

/** Secondary line under autocomplete main_text — clarify Pearson vs plain Mississauga. */
export function formatPredictionSecondary(opts: {
  mainText: string;
  secondaryText: string;
  description: string;
  types: string[];
}): string {
  const main = opts.mainText || "";
  const secondary = opts.secondaryText || "";
  const fromDesc = opts.description.includes(",")
    ? opts.description.slice(main.length).replace(/^,\s*/, "") || secondary
    : secondary;

  const blob = `${main} ${opts.description} ${opts.types.join(" ")}`;
  const isPearson =
    opts.types.includes("airport") ||
    /\bpearson\b/i.test(blob) ||
    /\byyz\b/i.test(blob);

  const cleaned = stripTrailingCountryLabel(fromDesc);

  if (
    isPearson &&
    /\bmississauga\b/i.test(cleaned) &&
    !/\btoronto\s+pearson\b/i.test(cleaned) &&
    !/\byyz\b/i.test(cleaned)
  ) {
    return `Toronto Pearson (YYZ) · ${cleaned}`;
  }

  return cleaned;
}
