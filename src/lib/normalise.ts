/**
 * CLUB360 normalisation functions.
 *
 * Rules for every function in this file:
 *  1. Pure: same input, same output, no database, no side effects.
 *  2. Never guess: if a value cannot be understood, return null.
 *  3. The original value is never changed. These functions only produce a
 *     comparable copy (e.g. email_norm) that is stored NEXT TO the original.
 */

type Input = string | null | undefined;

/**
 * Email: trim spaces, lowercase.
 * Decision: we do NOT strip Gmail dots or +tags. "ana.g@gmail.com" and
 * "anag@gmail.com" stay different, because treating them as one person would
 * be a guess.
 * Returns null if the result does not look like an email.
 */
export function normaliseEmail(input: Input): string | null {
  if (input == null) return null;
  const value = input.trim().toLowerCase();
  if (value === "") return null;
  const looksValid = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(value);
  return looksValid ? value : null;
}

/**
 * Phone: keep digits, output one format: "+<country code><number>".
 *  - Spanish numbers (9 digits starting 6, 7, 8 or 9) get "+34".
 *  - "0034..." and "+34..." and "34..." (11 digits) are all understood.
 *  - Other countries are accepted only when written with "+" or "00".
 *  - Anything else (too short, too long, letters only) returns null.
 */
export function normalisePhone(input: Input): string | null {
  if (input == null) return null;
  const raw = input.trim();
  if (raw === "") return null;

  const digits = raw.replace(/\D/g, "");
  if (digits === "") return null;

  const hasPlus = raw.startsWith("+");
  let international: string | null = null;

  if (hasPlus) {
    international = digits;
  } else if (digits.startsWith("00")) {
    international = digits.slice(2);
  } else if (/^[6-9]\d{8}$/.test(digits)) {
    international = "34" + digits; // Spanish national number
  } else if (/^34[6-9]\d{8}$/.test(digits)) {
    international = digits; // Spanish number written without "+"
  } else {
    return null; // cannot tell what country this is, so do not guess
  }

  // Spanish numbers must be exactly 34 + 9 digits.
  if (international.startsWith("34") && !/^34[6-9]\d{8}$/.test(international)) {
    return null;
  }
  // International numbers: 8 to 15 digits (E.164 maximum is 15).
  if (!/^\d{8,15}$/.test(international)) return null;

  return "+" + international;
}

/**
 * Name or city, FOR COMPARISON ONLY: trim, collapse repeated spaces,
 * lowercase, remove accents. "  MARÍA   López " -> "maria lopez".
 * The original is kept for display.
 */
export function normaliseText(input: Input): string | null {
  if (input == null) return null;
  const value = input
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // strip accent marks
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return value === "" ? null : value;
}

/** Full name comparison key: first + last, normalised. Null if either is missing. */
export function nameKey(first: Input, last: Input): string | null {
  const f = normaliseText(first);
  const l = normaliseText(last);
  return f && l ? `${f} ${l}` : null;
}

/**
 * Date: accepts exactly two formats, "yyyy-mm-dd" and "dd/mm/yyyy".
 * Returns "yyyy-mm-dd" (what Postgres wants) or null.
 * Impossible dates such as 31/02/2025 return null.
 * We never accept "01/02/2025"-style ambiguity beyond dd/mm/yyyy: in Spain
 * that format is always day first.
 */
export function parseDate(input: Input): string | null {
  if (input == null) return null;
  const value = input.trim();
  let y: number, m: number, d: number;

  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match) {
    y = Number(match[1]);
    m = Number(match[2]);
    d = Number(match[3]);
  } else {
    match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    if (!match) return null;
    d = Number(match[1]);
    m = Number(match[2]);
    y = Number(match[3]);
  }

  const check = new Date(Date.UTC(y, m - 1, d));
  const real =
    check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d;
  if (!real) return null;

  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Display name for the unified fan profile (NOT for matching).
 * Trims, collapses spaces, and fixes names written ALL CAPS or all lowercase.
 * Mixed-case names are left as typed. "  MARÍA   LÓPEZ " -> "María López".
 */
export function tidyName(input: Input): string | null {
  if (input == null) return null;
  const value = input.replace(/\s+/g, " ").trim();
  if (value === "") return null;
  const isUniform = value === value.toUpperCase() || value === value.toLowerCase();
  if (!isUniform) return value;
  return value
    .toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
}
