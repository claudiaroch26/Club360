import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseCsv } from "./csv";
import { SOURCES, mapRow, nullReport, type DbRow } from "./sources";

const load = (file: string) => parseCsv(readFileSync(path.join(process.cwd(), "data", file), "utf8"));

describe("parseCsv", () => {
  it("handles quotes, commas inside quotes and empty cells", () => {
    const rows = parseCsv('a,b,c\n1,"hello, world",\n2,"say ""hi""",x\n');
    expect(rows).toEqual([
      { a: "1", b: "hello, world", c: "" },
      { a: "2", b: 'say "hi"', c: "x" },
    ]);
  });
  it("handles Windows line endings and a missing final newline", () => {
    expect(parseCsv("a,b\r\n1,2\r\n3,4")).toEqual([
      { a: "1", b: "2" },
      { a: "3", b: "4" },
    ]);
  });
});

describe("mapRow", () => {
  const merch = SOURCES.find((s) => s.table === "source_merchandise")!;
  const base = {
    transaction_id: "TX-1", first_name: "Ana", last_name: "Ruiz", city: "", email: " ANA@Example.com ",
    phone: "612 34 56 78", email_consent: "true", sms_consent: "", purchase_date: "09/03/2025",
    product: "Cap", amount: "22", channel: "online", status: "completed",
  };

  it("keeps raw values untouched and fills the normalised copies", () => {
    const { row } = mapRow(merch, base);
    expect(row!.email).toBe(" ANA@Example.com "); // raw, never cleaned in place
    expect(row!.email_norm).toBe("ana@example.com");
    expect(row!.phone_norm).toBe("+34612345678");
    expect(row!.purchase_date).toBe("2025-03-09");
    expect(row!.city).toBeNull();
    expect(row!.sms_consent).toBeNull(); // blank = unknown, never "yes"
    expect(row!.email_consent).toBe(true);
  });
  it("rejects rows with an unreadable date instead of guessing", () => {
    const res = mapRow(merch, { ...base, purchase_date: "31/02/2025" });
    expect(res.row).toBeNull();
    expect(res.error).toContain("purchase_date");
  });
  it("stores an invalid email as NULL in email_norm", () => {
    expect(mapRow(merch, { ...base, email: "ana@@example.com" }).row!.email_norm).toBeNull();
  });
});

describe("real data files", () => {
  const expected: Record<string, number> = {
    source_ticketing: 1157,
    source_membership: 97,
    source_merchandise: 351,
    source_experiences: 84,
  };

  for (const cfg of SOURCES) {
    it(`${cfg.table}: every row loads, none rejected, ${expected[cfg.table]} rows`, () => {
      const raw = load(cfg.file);
      const results = raw.map((r) => mapRow(cfg, r));
      expect(results.filter((r) => r.row === null)).toHaveLength(0);
      expect(raw).toHaveLength(expected[cfg.table]);
      const ids = new Set(raw.map((r) => r[cfg.key]));
      expect(ids.size).toBe(raw.length);
    });
  }

  it("the experiences source has no email columns at all", () => {
    const cfg = SOURCES.find((s) => s.table === "source_experiences")!;
    const rows = load(cfg.file).map((r) => mapRow(cfg, r).row as DbRow);
    expect("email" in rows[0]).toBe(false);
    expect("email_norm" in rows[0]).toBe(false);
  });

  it("reports the 10 planted invalid emails as NULL normalised emails", () => {
    const cfg = SOURCES.find((s) => s.table === "source_merchandise")!;
    const raw = load(cfg.file);
    const rows = raw.map((r) => mapRow(cfg, r).row as DbRow);
    const invalid = rows.filter((r) => r.email !== null && r.email_norm === null);
    expect(invalid).toHaveLength(10);
    expect(nullReport(rows).email_norm).toBeGreaterThanOrEqual(10);
  });
});
