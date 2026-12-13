export const eur = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "—"
    : new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(n);

export const num = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : new Intl.NumberFormat("en-GB").format(n);

export const pct = (n: number, d: number) => (d === 0 ? "0%" : `${((100 * n) / d).toFixed(1)}%`);

/** "2026-11-29" -> "29 Nov 2026". Dates come from the database as plain yyyy-mm-dd. */
export const fmtDate = (s: string | null | undefined) =>
  s
    ? new Date(s.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "—";

export const STAGE_LABEL: Record<string, string> = {
  prospect: "Prospect",
  customer: "Customer",
  repeat_customer: "Repeat customer",
  member: "Member",
  lapsed: "Lapsed",
};

export const TYPE_LABEL: Record<string, string> = {
  ticket_purchase: "Ticket purchase",
  match_attendance: "Match attended",
  membership_start: "Membership",
  merchandise_purchase: "Merchandise",
  experience_booking: "Experience",
};

export const SOURCE_LABEL: Record<string, string> = {
  ticketing: "Ticketing",
  membership: "Membership",
  merchandise: "Merchandise",
  experiences: "Stadium experiences",
};

export const fullName = (f: { first_name: string | null; last_name: string | null }) =>
  [f.first_name, f.last_name].filter(Boolean).join(" ") || "Unnamed fan";
