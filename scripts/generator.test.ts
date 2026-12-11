import { describe, it, expect } from "vitest";
import { generate } from "./generator";
import { normaliseEmail, parseDate } from "../src/lib/normalise";

const g = generate();
type P = (typeof g.groundTruth.people)[number];
const people = g.groundTruth.people;
const traps = g.groundTruth.traps as Record<string, string[] & string[][]>;

describe("synthetic data generator", () => {
  it("is deterministic: same seed gives identical data", () => {
    expect(JSON.stringify(generate())).toBe(JSON.stringify(g));
  });

  it("keeps source IDs unique in every source", () => {
    const unique = (rows: Record<string, unknown>[], key: string) =>
      new Set(rows.map((r) => r[key])).size === rows.length;
    expect(unique(g.ticketing, "ticket_id")).toBe(true);
    expect(unique(g.membership, "membership_id")).toBe(true);
    expect(unique(g.merchandise, "transaction_id")).toBe(true);
    expect(unique(g.experiences, "booking_id")).toBe(true);
  });

  it("every source record belongs to exactly one ground-truth person", () => {
    const total = g.ticketing.length + g.membership.length + g.merchandise.length + g.experiences.length;
    expect(g.groundTruth.records.length).toBe(total);
    const ids = new Set(people.map((p) => p.gt));
    expect(g.groundTruth.records.every((r) => ids.has(r.person))).toBe(true);
  });

  it("stadium experiences have NO email column", () => {
    expect("email" in g.experiences[0]).toBe(false);
  });

  it("plants the exact number of identity traps", () => {
    expect(traps.two_email_same_phone).toHaveLength(12);
    expect(traps.bridge).toHaveLength(5);
    expect(traps.same_person_split).toHaveLength(8);
    expect(traps.homonym_pairs).toHaveLength(6);
    expect(traps.consent_conflict).toHaveLength(15);
    expect(traps.invalid_email_records).toHaveLength(10);
  });

  it("homonym pairs share name and city but are different people", () => {
    for (const [a, b] of traps.homonym_pairs as unknown as string[][]) {
      const pa = people.find((p) => p.gt === a)!;
      const pb = people.find((p) => p.gt === b)!;
      expect(a).not.toBe(b);
      expect([pa.first_name, pa.last_name, pa.city]).toEqual([pb.first_name, pb.last_name, pb.city]);
    }
  });

  it("invalid emails normalise to null and are never guessed", () => {
    for (const id of traps.invalid_email_records) {
      const row = g.merchandise.find((r) => r.transaction_id === id)!;
      expect(normaliseEmail(row.email as string)).toBeNull();
    }
  });

  it("all dates in the dd/mm/yyyy sources can be parsed", () => {
    for (const r of g.merchandise) expect(parseDate(r.purchase_date as string)).not.toBeNull();
    for (const r of g.experiences) expect(parseDate(r.booking_date as string)).not.toBeNull();
  });

  it("ticketing and membership never lack both email and phone", () => {
    const bad = [...g.ticketing, ...g.membership].filter(
      (r) => !String(r.email ?? "").trim() && !String(r.phone ?? "").trim(),
    );
    expect(bad).toHaveLength(0);
  });

  it("any opt-out wins: consent-conflict people expect NO email consent", () => {
    for (const id of traps.consent_conflict) {
      expect(people.find((p) => p.gt === id)!.expected_email_consent).toBe(false);
    }
  });

  it("Segment 2 contains only truly engaged fans (decoys are excluded)", () => {
    const seg2 = people.filter((p: P) => p.in_segment_engaged_no_merch);
    expect(seg2.length).toBeGreaterThan(20);
    expect(seg2.every((p) => p.archetype === "engaged_no_merch")).toBe(true);
    expect(people.filter((p) => p.archetype === "near_miss_engaged").some((p) => p.in_segment_engaged_no_merch)).toBe(false);
    expect(people.filter((p) => p.archetype === "engaged_with_merch").some((p) => p.in_segment_engaged_no_merch)).toBe(false);
  });

  it("Segment 1 excludes people who attended in the last 9 months", () => {
    expect(people.filter((p) => p.archetype === "almost_lapsed").some((p) => p.in_segment_lapsed_ticket_buyers)).toBe(false);
    expect(people.filter((p) => p.archetype === "engaged_no_merch").some((p) => p.in_segment_lapsed_ticket_buyers)).toBe(false);
    expect(people.filter((p) => p.in_segment_lapsed_ticket_buyers).length).toBeGreaterThan(30);
  });

  it("covers every lifecycle stage", () => {
    const stages = new Set(people.map((p) => p.expected_lifecycle));
    for (const s of ["prospect", "customer", "repeat_customer", "member", "lapsed"]) {
      expect(stages.has(s)).toBe(true);
    }
  });
});
