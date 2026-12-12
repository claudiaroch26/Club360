/**
 * CLUB360 identity resolution: the matcher.
 *
 * A PURE function: it takes source records (plus any decisions already made)
 * and returns the new decisions. It never touches the database, so it can be
 * tested against the ground-truth answer key.
 *
 * Principles
 *  - The CRM person ID is minted here (CRM-000001...). It is never an email,
 *    a phone number or a source ID.
 *  - Source records are never changed. We only add a LINK saying which person
 *    a record belongs to, by which rule, with what confidence.
 *  - Never merge on a similar name alone.
 *  - Repeatable: a record that already has a link is skipped, so running the
 *    matcher twice changes nothing.
 *
 * Rules, checked in this order (first hit wins):
 *   1   normalised email already linked to a person        -> auto match (1.00)
 *   2b  experience whose ticket ID is a known ticket       -> auto match (0.95)
 *   2   no email, phone matches exactly one person         -> auto match (0.90)
 *   3   has email, no email match, phone matches a person
 *       who has a different email                          -> match + review (0.70)
 *   4   same name + same city, nothing else shared         -> NEW person + review (0.50)
 *   5   nothing matches                                    -> NEW person (1.00)
 *       (no email, phone or ticket at all                  -> NEW person + review (0.30))
 */
import { nameKey, normaliseText, tidyName } from "./normalise";

export type SourceName = "ticketing" | "membership" | "merchandise" | "experiences";

export interface SourceRecord {
  source: SourceName;
  id: string; // the ORIGINAL source ID
  first: string | null;
  last: string | null;
  city: string | null;
  email: string | null; // already normalised (null = none or unusable)
  phone: string | null; // already normalised
  ticketId: string | null; // experiences only
  emailConsent: boolean | null; // null = unknown
  smsConsent: boolean | null;
}

export type MatchMethod =
  | "email_exact"
  | "ticket_id"
  | "phone_exact"
  | "phone_diff_email"
  | "new_person"
  | "manual_merge";

export type ReviewReason = "phone_diff_email" | "name_city" | "bridge" | "name_only";

export interface PersonState {
  id: string;
  first: string | null;
  last: string | null;
  city: string | null;
  email: string | null;
  phone: string | null;
  emailConsent: boolean;
  smsConsent: boolean;
  mergedInto: string | null;
}

export interface LinkState {
  source: SourceName;
  recordId: string;
  personId: string;
  method: MatchMethod;
  confidence: number;
  reviewFlag: boolean;
}

export interface ReviewState {
  source: SourceName;
  recordId: string;
  personId: string; // where the record sits now
  candidateId: string | null; // the possible duplicate
  reason: ReviewReason;
  confidence: number;
  status: "pending" | "merged" | "kept_separate";
}

export interface MatchState {
  persons: PersonState[];
  links: LinkState[];
  reviews: ReviewState[];
}

export interface MatchOutput {
  state: MatchState;
  /** How many records each rule resolved in THIS run (the per-pass counts). */
  counts: Record<string, number>;
}

const SOURCE_ORDER: SourceName[] = ["ticketing", "membership", "merchandise", "experiences"];
const key = (source: string, id: string) => `${source}|${id}`;
const pad = (n: number) => `CRM-${String(n).padStart(6, "0")}`;

export function emptyState(): MatchState {
  return { persons: [], links: [], reviews: [] };
}

export function resolve(records: SourceRecord[], existing: MatchState = emptyState()): MatchOutput {
  const persons = new Map<string, PersonState>(existing.persons.map((p) => [p.id, { ...p }]));
  const links = new Map<string, LinkState>(existing.links.map((l) => [key(l.source, l.recordId), { ...l }]));
  const reviews: ReviewState[] = existing.reviews.map((r) => ({ ...r }));
  const byKey = new Map(records.map((r) => [key(r.source, r.id), r]));

  // ---- indexes (rebuilt from existing decisions, then kept up to date)
  const emailIdx = new Map<string, string>(); // email -> person
  const phoneIdx = new Map<string, Set<string>>(); // phone -> persons
  const ticketIdx = new Map<string, string>(); // ticket ID -> person
  const nameIdx = new Map<string, Set<string>>(); // "name|city" -> persons
  const personEmails = new Map<string, Set<string>>(); // person -> all emails seen

  const live = (id: string): string => {
    let p = persons.get(id)!;
    while (p.mergedInto) p = persons.get(p.mergedInto)!;
    return p.id;
  };

  function index(rec: SourceRecord, personId: string) {
    if (rec.email) {
      if (!emailIdx.has(rec.email)) emailIdx.set(rec.email, personId);
      if (!personEmails.has(personId)) personEmails.set(personId, new Set());
      personEmails.get(personId)!.add(rec.email);
    }
    if (rec.phone) {
      if (!phoneIdx.has(rec.phone)) phoneIdx.set(rec.phone, new Set());
      phoneIdx.get(rec.phone)!.add(personId);
    }
    if (rec.source === "ticketing") ticketIdx.set(rec.id, personId);
    const nk = nameKey(rec.first, rec.last);
    const city = normaliseText(rec.city);
    if (nk && city) {
      const k = `${nk}|${city}`;
      if (!nameIdx.has(k)) nameIdx.set(k, new Set());
      nameIdx.get(k)!.add(personId);
    }
  }

  for (const l of links.values()) {
    const rec = byKey.get(key(l.source, l.recordId));
    if (rec) index(rec, l.personId);
  }

  let nextNumber = [...persons.keys()].reduce((m, id) => Math.max(m, Number(id.slice(4))), 0) + 1;
  const counts: Record<string, number> = {
    records_seen: records.length,
    already_linked_skipped: 0,
    rule1_email_exact: 0,
    rule2b_ticket_id: 0,
    rule2_phone_exact: 0,
    rule3_phone_diff_email_flagged: 0,
    rule4_name_city_to_review: 0,
    rule5_new_person: 0,
    rule5_new_person_no_identifier_to_review: 0,
    phone_shared_by_several_people_to_review: 0,
    bridge_reviews_created: 0,
  };

  const todo = records
    .filter((r) => {
      const done = links.has(key(r.source, r.id));
      if (done) counts.already_linked_skipped++;
      return !done;
    })
    .sort(
      (a, b) =>
        SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source) || a.id.localeCompare(b.id),
    );

  const addReview = (
    r: SourceRecord,
    personId: string,
    candidateId: string | null,
    reason: ReviewReason,
    confidence: number,
  ) => reviews.push({ source: r.source, recordId: r.id, personId, candidateId, reason, confidence, status: "pending" });

  function createPerson(r: SourceRecord): string {
    const id = pad(nextNumber++);
    persons.set(id, {
      id,
      first: tidyName(r.first),
      last: tidyName(r.last),
      city: tidyName(r.city),
      email: null,
      phone: null,
      emailConsent: false,
      smsConsent: false,
      mergedInto: null,
    });
    return id;
  }

  for (const r of todo) {
    const emailPerson = r.email && emailIdx.has(r.email) ? live(emailIdx.get(r.email)!) : null;
    const ticketPerson =
      r.source === "experiences" && r.ticketId && ticketIdx.has(r.ticketId)
        ? live(ticketIdx.get(r.ticketId)!)
        : null;
    const phonePeople = new Set<string>();
    if (r.phone) for (const p of phoneIdx.get(r.phone) ?? []) phonePeople.add(live(p));

    let personId: string;
    let method: MatchMethod;
    let confidence: number;
    let reviewFlag = false;

    if (emailPerson) {
      // Rule 1
      personId = emailPerson;
      method = "email_exact";
      confidence = 1.0;
      counts.rule1_email_exact++;
      for (const c of phonePeople) {
        if (c !== personId) {
          addReview(r, personId, c, "bridge", 0.7);
          counts.bridge_reviews_created++;
        }
      }
    } else if (ticketPerson) {
      // Rule 2b
      personId = ticketPerson;
      method = "ticket_id";
      confidence = 0.95;
      counts.rule2b_ticket_id++;
      for (const c of phonePeople) {
        if (c !== personId) {
          addReview(r, personId, c, "bridge", 0.7);
          counts.bridge_reviews_created++;
        }
      }
    } else if (phonePeople.size === 1) {
      const [candidate] = [...phonePeople];
      personId = candidate;
      const candidateHasEmail = (personEmails.get(candidate)?.size ?? 0) > 0;
      if (r.email && candidateHasEmail) {
        // Rule 3: same phone, different email -> match, but flag for a human
        method = "phone_diff_email";
        confidence = 0.7;
        reviewFlag = true;
        addReview(r, personId, candidate, "phone_diff_email", 0.7);
        counts.rule3_phone_diff_email_flagged++;
      } else {
        // Rule 2: nothing conflicts
        method = "phone_exact";
        confidence = 0.9;
        counts.rule2_phone_exact++;
      }
    } else {
      // No automatic match. Never auto-merge from here on.
      personId = createPerson(r);
      method = "new_person";
      confidence = 1.0;

      if (phonePeople.size > 1) {
        // A phone shared by several different people (e.g. a family line): do not guess.
        confidence = 0.5;
        for (const c of phonePeople) addReview(r, personId, c, "bridge", 0.5);
        counts.phone_shared_by_several_people_to_review++;
      } else {
        const nk = nameKey(r.first, r.last);
        const city = normaliseText(r.city);
        const candidates = new Set<string>();
        if (nk && city) for (const p of nameIdx.get(`${nk}|${city}`) ?? []) candidates.add(live(p));
        if (candidates.size > 0) {
          // Rule 4: same name + city only -> new person, queued for a human
          confidence = 0.5;
          for (const c of candidates) addReview(r, personId, c, "name_city", 0.5);
          counts.rule4_name_city_to_review++;
        } else if (!r.email && !r.phone && !ticketPerson) {
          // Rule 5, but with nothing to identify them by
          confidence = 0.3;
          addReview(r, personId, null, "name_only", 0.3);
          counts.rule5_new_person_no_identifier_to_review++;
        } else {
          counts.rule5_new_person++;
        }
      }
    }

    links.set(key(r.source, r.id), {
      source: r.source,
      recordId: r.id,
      personId,
      method,
      confidence,
      reviewFlag,
    });
    index(r, personId);

    // Fill gaps on the unified profile (never overwrite what is there).
    const p = persons.get(personId)!;
    if (!p.email && r.email && emailIdx.get(r.email) === personId) p.email = r.email;
    if (!p.phone && r.phone) p.phone = r.phone;
    if (!p.first && r.first) p.first = tidyName(r.first);
    if (!p.last && r.last) p.last = tidyName(r.last);
    if (!p.city && r.city) p.city = tidyName(r.city);
  }

  // ---- Consent: ANY OPT-OUT WINS. Unknown never counts as yes.
  const emailVotes = new Map<string, boolean[]>();
  const smsVotes = new Map<string, boolean[]>();
  for (const l of links.values()) {
    const rec = byKey.get(key(l.source, l.recordId));
    if (!rec) continue;
    const pid = live(l.personId);
    if (rec.emailConsent !== null) emailVotes.set(pid, [...(emailVotes.get(pid) ?? []), rec.emailConsent]);
    if (rec.smsConsent !== null) smsVotes.set(pid, [...(smsVotes.get(pid) ?? []), rec.smsConsent]);
  }
  for (const p of persons.values()) {
    const e = emailVotes.get(p.id) ?? [];
    const s = smsVotes.get(p.id) ?? [];
    p.emailConsent = e.length > 0 && e.every(Boolean);
    p.smsConsent = s.length > 0 && s.every(Boolean);
  }

  return {
    state: { persons: [...persons.values()], links: [...links.values()], reviews },
    counts,
  };
}

/**
 * Merge two people (used when a reviewer approves a duplicate).
 * The OLDER CRM ID survives; the other is kept, with merged_into pointing at
 * the survivor, so anything that referenced it still resolves. Source records
 * are never touched. Links are re-pointed but keep how they were first matched.
 */
export function mergePersons(state: MatchState, a: string, b: string): MatchState {
  if (a === b) return state;
  const [survivor, loser] = a < b ? [a, b] : [b, a];
  const persons = state.persons.map((p) => {
    if (p.id === loser) return { ...p, mergedInto: survivor };
    if (p.id === survivor) {
      const l = state.persons.find((x) => x.id === loser)!;
      return { ...p, email: p.email ?? l.email, phone: p.phone ?? l.phone };
    }
    return { ...p };
  });
  // Keep each link's ORIGINAL method and confidence: that is the audit trail.
  const links = state.links.map((l) => (l.personId === loser ? { ...l, personId: survivor } : { ...l }));
  const reviews = state.reviews.map((r) => {
    const between =
      (r.personId === loser && r.candidateId === survivor) ||
      (r.personId === survivor && r.candidateId === loser);
    const moved = r.personId === loser ? { ...r, personId: survivor } : { ...r };
    return between && r.status === "pending" ? { ...moved, status: "merged" as const } : moved;
  });
  return { persons, links, reviews };
}
