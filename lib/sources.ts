import { normaliseEmail, normalisePhone, parseDate } from "./normalise";
import type { SourceName, SourceRecord } from "./matcher";

/**
 * How each source CSV maps to its database table.
 * Rule: the raw values are stored EXACTLY as they arrived (never cleaned in
 * place). Only the *_norm columns hold cleaned copies, and only dates are
 * converted, because the database needs a real date type.
 */
type ColType = "text" | "bool" | "num" | "date";
interface Col {
  name: string;
  type: ColType;
  required?: boolean; // for dates: reject the row if missing or unreadable
}

export interface SourceConfig {
  table: string;
  file: string;
  key: string;
  columns: Col[];
  hasEmail: boolean;
  hasPhone: boolean;
}

const t = (name: string): Col => ({ name, type: "text" });
const b = (name: string): Col => ({ name, type: "bool" });
const n = (name: string): Col => ({ name, type: "num" });
const d = (name: string, required = false): Col => ({ name, type: "date", required });

export const SOURCES: SourceConfig[] = [
  {
    table: "source_ticketing",
    file: "ticketing.csv",
    key: "ticket_id",
    hasEmail: true,
    hasPhone: true,
    columns: [
      t("ticket_id"), t("first_name"), t("last_name"), t("city"), t("email"), t("phone"),
      b("email_consent"), b("sms_consent"), d("purchase_date", true), t("match_name"),
      d("match_date"), t("ticket_type"), n("amount"), t("status"), t("attendance_status"),
    ],
  },
  {
    table: "source_membership",
    file: "membership.csv",
    key: "membership_id",
    hasEmail: true,
    hasPhone: true,
    columns: [
      t("membership_id"), t("first_name"), t("last_name"), t("city"), t("email"), t("phone"),
      b("email_consent"), b("sms_consent"), t("membership_type"), d("start_date", true),
      d("renewal_date"), t("status"), n("amount"),
    ],
  },
  {
    table: "source_merchandise",
    file: "merchandise.csv",
    key: "transaction_id",
    hasEmail: true,
    hasPhone: true,
    columns: [
      t("transaction_id"), t("first_name"), t("last_name"), t("city"), t("email"), t("phone"),
      b("email_consent"), b("sms_consent"), d("purchase_date", true), t("product"),
      n("amount"), t("channel"), t("status"),
    ],
  },
  {
    table: "source_experiences",
    file: "experiences.csv",
    key: "booking_id",
    hasEmail: false,
    hasPhone: true,
    columns: [
      t("booking_id"), t("ticket_id"), t("first_name"), t("last_name"), t("city"), t("phone"),
      d("booking_date", true), t("experience_type"), n("amount"),
    ],
  },
];

export type DbRow = Record<string, string | number | boolean | null>;

export interface MapResult {
  row: DbRow | null;
  error?: string;
}

/** Convert one raw CSV row into a database row, or explain why it is rejected. */
export function mapRow(cfg: SourceConfig, raw: Record<string, string>): MapResult {
  const row: DbRow = {};
  for (const col of cfg.columns) {
    const value = raw[col.name] ?? "";
    if (col.type === "text") {
      row[col.name] = value === "" ? null : value; // stored exactly as received
    } else if (col.type === "bool") {
      row[col.name] = value === "true" ? true : value === "false" ? false : null; // blank = unknown
    } else if (col.type === "num") {
      const num = value === "" ? 0 : Number(value);
      if (Number.isNaN(num)) return { row: null, error: `${col.name}: not a number ("${value}")` };
      row[col.name] = num;
    } else {
      const iso = value === "" ? null : parseDate(value);
      if (value !== "" && iso === null) {
        return { row: null, error: `${col.name}: unreadable date ("${value}")` };
      }
      if (col.required && iso === null) return { row: null, error: `${col.name}: required date missing` };
      row[col.name] = iso;
    }
  }
  if (cfg.hasEmail) row.email_norm = normaliseEmail(raw.email ?? "");
  if (cfg.hasPhone) row.phone_norm = normalisePhone(raw.phone ?? "");
  return { row };
}

/** Count NULLs per column: these are findings about data quality, not errors. */
export function nullReport(rows: DbRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    for (const [k, v] of Object.entries(r)) {
      if (v === null) out[k] = (out[k] ?? 0) + 1;
    }
  }
  return out;
}

const ID_COLUMN: Record<SourceName, string> = {
  ticketing: "ticket_id",
  membership: "membership_id",
  merchandise: "transaction_id",
  experiences: "booking_id",
};

/** Turn a database row (or a mapped CSV row) into what the matcher needs. */
export function toSourceRecord(source: SourceName, row: Record<string, unknown>): SourceRecord {
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  const bool = (v: unknown) => (typeof v === "boolean" ? v : null);
  return {
    source,
    id: String(row[ID_COLUMN[source]]),
    first: str(row.first_name),
    last: str(row.last_name),
    city: str(row.city),
    email: str(row.email_norm),
    phone: str(row.phone_norm),
    ticketId: source === "experiences" ? str(row.ticket_id) : null,
    emailConsent: bool(row.email_consent),
    smsConsent: bool(row.sms_consent),
  };
}

export const TABLE_SOURCE: Record<string, SourceName> = {
  source_ticketing: "ticketing",
  source_membership: "membership",
  source_merchandise: "merchandise",
  source_experiences: "experiences",
};
