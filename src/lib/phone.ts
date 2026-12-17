/**
 * Normalizes Indian phone numbers to +91 E.164 format.
 * Returns null if blank; returns an error if provided but invalid.
 */
export function normalizeIndianPhone(raw: string): {
  e164: string | null;
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { e164: null, error: null };
  }

  const digits = trimmed.replace(/[\s\-()]/g, "");
  if (/^\+91[6-9]\d{9}$/.test(digits)) {
    return { e164: digits, error: null };
  }
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return { e164: `+${digits}`, error: null };
  }
  if (/^0?[6-9]\d{9}$/.test(digits)) {
    const tenDigits = digits.startsWith("0") ? digits.slice(1) : digits;
    return { e164: `+91${tenDigits}`, error: null };
  }

  return {
    e164: null,
    error: "Enter a valid 10-digit Indian mobile number.",
  };
}
