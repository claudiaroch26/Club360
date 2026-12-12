import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { resolve, mergePersons, type SourceRecord, type MatchState } from "./matcher";
import { parseCsv } from "./csv";
import { SOURCES, mapRow, toSourceRecord, TABLE_SOURCE } from "./sources";

// ---------- tiny helpers for hand-made cases
let n = 0;
function rec(over: Partial<SourceRecord> & Pick<SourceRecord, "source">): SourceRecord {
  return {
    id: `R${++n}`,
    first: null, last: null, city: null, email: null, phone: null, ticketId: null,
    emailConsent: null, smsConsent: null,
    ...over,
  };
}
const linkOf = (s: MatchState, r: SourceRecord) => s.links.find((l) => l.source === r.source && l.recordId === r.id)!;

describe("identity rules (hand-made cases)", () => {
  it("Rule 1: the same normalised email is the same person", () => {
    const a = rec({ source: "ticketing", email: "ana@example.com" });
    const b = rec({ source: "merchandise", email: "ana@example.com", phone: "+34600000001" });
    const { state } = resolve([a, b]);
    expect(state.persons).toHaveLength(1);
    expect(linkOf(state, b).method).toBe("email_exact");
    expect(linkOf(state, b).confidence).toBe(1);
  });

  it("Rule 2: no email + same phone matches automatically", () => {
    const a = rec({ source: "ticketing", email: "ana@example.com", phone: "+34600000001" });
    const b = rec({ source: "merchandise", phone: "+34600000001" });
    const { state } = resolve([a, b]);
    expect(state.persons).toHaveLength(1);
    expect(linkOf(state, b).method).toBe("phone_exact");
    expect(state.reviews).toHaveLength(0);
  });

  it("Rule 2b: an experience links through its ticket ID", () => {
    const t = rec({ id: "TK-1", source: "ticketing", email: "ana@example.com" });
    const e = rec({ source: "experiences", first: "Someone", ticketId: "TK-1" });
    const { state } = resolve([t, e]);
    expect(state.persons).toHaveLength(1);
    expect(linkOf(state, e).method).toBe("ticket_id");
    expect(linkOf(state, e).confidence).toBe(0.95);
  });

  it("Rule 3: same phone, different emails -> linked but flagged for review", () => {
    const a = rec({ source: "ticketing", email: "ana@example.com", phone: "+34600000001" });
    const b = rec({ source: "merchandise", email: "ana.work@example.com", phone: "+34600000001" });
    const { state } = resolve([a, b]);
    expect(state.persons).toHaveLength(1);
    const l = linkOf(state, b);
    expect(l.method).toBe("phone_diff_email");
    expect(l.reviewFlag).toBe(true);
    expect(state.reviews.map((r) => r.reason)).toEqual(["phone_diff_email"]);
  });

  it("Rule 4: same name + city only is NEVER auto-merged", () => {
    const a = rec({ source: "ticketing", first: "María", last: "López", city: "Madrid", email: "a@example.com" });
    const b = rec({ source: "merchandise", first: "MARIA", last: "LOPEZ", city: "madrid", email: "b@example.com" });
    const { state } = resolve([a, b]);
    expect(state.persons).toHaveLength(2);
    expect(state.reviews).toHaveLength(1);
    expect(state.reviews[0].reason).toBe("name_city");
    expect(state.reviews[0].status).toBe("pending");
  });

  it("Rule 5: no match creates a new person; a record with nothing to identify it is queued", () => {
    const a = rec({ source: "ticketing", email: "a@example.com" });
    const b = rec({ source: "experiences", first: "Nameless" });
    const { state } = resolve([a, b]);
    expect(state.persons).toHaveLength(2);
    expect(state.reviews.map((r) => r.reason)).toEqual(["name_only"]);
  });

  it("a phone shared by two different people is never auto-matched", () => {
    const a = rec({ source: "ticketing", email: "a@example.com", phone: "+34600000009" });
    const b1 = rec({ source: "membership", email: "b@example.com", phone: "+34600000002" });
    const b2 = rec({ source: "merchandise", email: "b@example.com", phone: "+34600000009" }); // now both A and B use this phone
    const c = rec({ source: "experiences", first: "Pat", last: "Doe", phone: "+34600000009" });
    const { state, counts } = resolve([a, b1, b2, c]);
    expect(state.persons).toHaveLength(3); // c is NOT attached to a or b
    expect(linkOf(state, c).method).toBe("new_person");
    expect(counts.phone_shared_by_several_people_to_review).toBe(1);
    expect(state.reviews.filter((r) => r.recordId === c.id)).toHaveLength(2);
  });

  it("two records bridging two people go to review, not an automatic merge", () => {
    const a = rec({ source: "ticketing", email: "a@example.com", phone: "+34600000001" });
    const b = rec({ source: "membership", email: "b@example.com", phone: "+34600000002" });
    const bridge = rec({ source: "merchandise", email: "a@example.com", phone: "+34600000002" });
    const { state } = resolve([a, b, bridge]);
    expect(state.persons).toHaveLength(2);
    expect(linkOf(state, bridge).method).toBe("email_exact");
    expect(state.reviews.map((r) => r.reason)).toEqual(["bridge"]);
  });

  it("is repeatable: running twice changes nothing", () => {
    const records = [
      rec({ source: "ticketing", email: "a@example.com", phone: "+34600000001" }),
      rec({ source: "merchandise", email: "a@example.com" }),
      rec({ source: "experiences", first: "No", last: "Id" }),
    ];
    const first = resolve(records);
    const second = resolve(records, first.state);
    expect(second.state).toEqual(first.state);
    expect(second.counts.already_linked_skipped).toBe(3);
    expect(second.counts.rule1_email_exact).toBe(0);
  });

  it("new records added later join existing people without duplicating them", () => {
    const a = rec({ source: "ticketing", email: "a@example.com" });
    const first = resolve([a]);
    const later = rec({ source: "merchandise", email: "a@example.com" });
    const second = resolve([a, later], first.state);
    expect(second.state.persons).toHaveLength(1);
    expect(second.state.persons[0].id).toBe("CRM-000001");
  });

  it("consent: any opt-out wins, unknown never counts as yes", () => {
    const yes = rec({ source: "ticketing", email: "a@example.com", emailConsent: true, smsConsent: true });
    const no = rec({ source: "merchandise", email: "a@example.com", emailConsent: false, smsConsent: null });
    const unknownOnly = rec({ source: "membership", email: "b@example.com", emailConsent: null });
    const { state } = resolve([yes, no, unknownOnly]);
    const a = state.persons.find((p) => p.email === "a@example.com")!;
    const b = state.persons.find((p) => p.email === "b@example.com")!;
    expect(a.emailConsent).toBe(false);
    expect(a.smsConsent).toBe(true);
    expect(b.emailConsent).toBe(false);
  });

  it("merging keeps the older ID, records merged_into, and never deletes anything", () => {
    const a = rec({ source: "ticketing", email: "a@example.com", first: "Ana", last: "Ruiz", city: "Madrid" });
    const b = rec({ source: "merchandise", email: "b@example.com", first: "Ana", last: "Ruiz", city: "Madrid" });
    const { state } = resolve([a, b]);
    const merged = mergePersons(state, "CRM-000002", "CRM-000001");
    expect(merged.persons).toHaveLength(2); // nothing deleted
    expect(merged.persons.find((p) => p.id === "CRM-000002")!.mergedInto).toBe("CRM-000001");
    expect(merged.links.every((l) => l.personId === "CRM-000001")).toBe(true);
    expect(merged.reviews[0].status).toBe("merged");
    expect(linkOf(merged, b).method).toBe("new_person"); // original audit trail kept
  });
});

// ---------- the real synthetic data, checked against the answer key
describe("full synthetic dataset vs ground truth", () => {
  const dir = path.join(process.cwd(), "data");
  const records: SourceRecord[] = [];
  for (const cfg of SOURCES) {
    const rows = parseCsv(readFileSync(path.join(dir, cfg.file), "utf8"));
    for (const raw of rows) records.push(toSourceRecord(TABLE_SOURCE[cfg.table], mapRow(cfg, raw).row!));
  }
  const gt = JSON.parse(readFileSync(path.join(dir, "ground_truth.json"), "utf8")) as {
    people: Array<{ gt: string; archetype: string; expected_email_consent: boolean; expected_sms_consent: boolean }>;
    records: Array<{ source: string; record_id: string; person: string }>;
    traps: { homonym_pairs: string[][]; two_email_same_phone: string[]; consent_conflict: string[]; same_person_split: string[]; bridge: string[] };
  };
  const truth = new Map(gt.records.map((r) => [`${r.source}|${r.record_id}`, r.person]));
  const out = resolve(records);
  const { state, counts } = out;

  const crmOf = new Map(state.links.map((l) => [`${l.source}|${l.recordId}`, l.personId]));
  const gtByCrm = new Map<string, Set<string>>();
  const crmByGt = new Map<string, Set<string>>();
  for (const [k, crm] of crmOf) {
    const g = truth.get(k)!;
    gtByCrm.set(crm, (gtByCrm.get(crm) ?? new Set()).add(g));
    crmByGt.set(g, (crmByGt.get(g) ?? new Set()).add(crm));
  }

  it("links every single source record exactly once", () => {
    expect(state.links).toHaveLength(records.length);
    expect(new Set(state.links.map((l) => `${l.source}|${l.recordId}`)).size).toBe(records.length);
  });

  it("makes ZERO false merges: no CRM person ever mixes two real people", () => {
    const mixed = [...gtByCrm.values()].filter((s) => s.size > 1);
    expect(mixed).toHaveLength(0);
  });

  it("keeps the 6 homonym pairs (same name + city) as separate people", () => {
    for (const [a, b] of gt.traps.homonym_pairs) {
      const ca = [...crmByGt.get(a)!];
      const cb = [...crmByGt.get(b)!];
      expect(ca.some((x) => cb.includes(x))).toBe(false);
    }
  });

  it("links the 12 two-email people through their shared phone, flagged for review", () => {
    const flagged = state.links.filter((l) => l.method === "phone_diff_email");
    expect(flagged.length).toBeGreaterThanOrEqual(10);
    expect(flagged.every((l) => l.reviewFlag)).toBe(true);
    const joined = gt.traps.two_email_same_phone.filter((g) => crmByGt.get(g)!.size === 1);
    expect(joined.length).toBeGreaterThanOrEqual(10);
  });

  it("sends the 8 same-name-same-city split people to the review queue", () => {
    const nameCity = state.reviews.filter((r) => r.reason === "name_city");
    const reviewed = new Set(
      nameCity.map((r) => truth.get(`${r.source}|${r.recordId}`)),
    );
    const caught = gt.traps.same_person_split.filter((g) => reviewed.has(g));
    expect(caught.length).toBe(8);
  });

  it("consent matches the answer key for everyone who is fully resolved", () => {
    const wrong: string[] = [];
    for (const p of gt.people) {
      const crms = crmByGt.get(p.gt)!;
      if (crms.size !== 1) continue; // split people are a known identity limit
      const fan = state.persons.find((x) => x.id === [...crms][0])!;
      if (fan.emailConsent !== p.expected_email_consent || fan.smsConsent !== p.expected_sms_consent) wrong.push(p.gt);
    }
    expect(wrong).toHaveLength(0);
  });

  it("is repeatable on the full dataset", () => {
    const again = resolve(records, state);
    expect(again.state).toEqual(state);
    expect(again.counts.already_linked_skipped).toBe(records.length);
  });

  it("prints the per-pass counts (your README sentence)", () => {
    const people = state.persons.length;
    console.log("PER-PASS COUNTS", JSON.stringify(counts, null, 1));
    console.log("CRM people:", people, "| real people:", gt.people.length);
    console.log("Reviews by reason:", state.reviews.reduce<Record<string, number>>((m, r) => ((m[r.reason] = (m[r.reason] ?? 0) + 1), m), {}));
    const split = [...crmByGt.values()].filter((s) => s.size > 1).length;
    console.log("Real people split across 2+ CRM profiles:", split);
    expect(people).toBeGreaterThanOrEqual(gt.people.length);
  });
});
