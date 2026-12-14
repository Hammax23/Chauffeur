/** Phone checks for the web booking forms and /api/reservation. */

// "max" metadata checks each country's real number ranges, not only the length.
import { parsePhoneNumberFromString } from "libphonenumber-js/max";

/** Drop anything that can't be part of a phone number. Use in onChange. */
export function cleanPhoneInput(value: string): string {
  return value.replace(/[^\d+()\-.\s]/g, "");
}

/** Returns an error message, or null when the number is plausible. */
export function validateBookingPhone(phone: string, countryCode = "+1"): string | null {
  const raw = String(phone || "").trim();
  if (!raw) return "Please enter your phone number.";
  const invalid = `Please enter a valid ${countryCode} phone number.`;
  if (!/^\+?[\d\s()\-.]+$/.test(raw)) return invalid;

  const code = countryCode.replace("+", "");
  // Handles the trunk 0 (07400…, 06…) and a repeated country code for us.
  const parsed = parsePhoneNumberFromString(raw, { defaultCallingCode: code });
  if (!parsed || parsed.countryCallingCode !== code || !parsed.isValid()) return invalid;
  if (/^(\d)\1+$/.test(parsed.nationalNumber)) return invalid;
  return null;
}

/** Recipient field has no country picker: +1 unless typed with another "+" code. */
export function validateRecipientPhone(phone: string): string | null {
  const raw = String(phone || "").trim();
  const international = raw.startsWith("+") && !raw.startsWith("+1");
  const ok = international
    ? /^\+[\d\s()\-.]+$/.test(raw) && Boolean(parsePhoneNumberFromString(raw)?.isValid())
    : !validateBookingPhone(raw, "+1");
  return ok ? null : "Please enter a valid recipient phone number.";
}
