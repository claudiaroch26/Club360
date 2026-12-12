import type { SupabaseClient } from "@supabase/supabase-js";
import {
  resolve,
  emptyState,
  type MatchState,
  type PersonState,
  type LinkState,
  type ReviewState,
  type SourceName,
  type SourceRecord,
} from "./matcher";
import { toSourceRecord, TABLE_SOURCE } from "./sources";

/**
 * The database side of identity resolution:
 *   load source records + earlier decisions -> run the pure matcher -> save ONLY the new decisions.
 * Source tables are only ever READ here.
 */

const PK: Record<string, string> = {
  source_ticketing: "ticket_id",
  source_membership: "membership_id",
  source_merchandise: "transaction_id",
  source_experiences: "booking_id",
  fan: "crm_person_id",
  fan_source_link: "link_id",
  identity_review: "review_id",
};

// Supabase returns at most 1000 rows per request, so read page by page.
async function fetchAll(db: SupabaseClient, table: string): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from(table)
      .select("*")
      .order(PK[table])
      .range(from, from + 999);
    if (error) throw new Error(`Reading ${table}: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function insertChunks(
  db: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  onConflict?: string,
) {
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const q = onConflict
      ? db.from(table).upsert(chunk, { onConflict, ignoreDuplicates: true })
      : db.from(table).insert(chunk);
    const { error } = await q;
    if (error) throw new Error(`Writing ${table}: ${error.message}`);
  }
}

const personRow = (p: PersonState) => ({
  crm_person_id: p.id,
  first_name: p.first,
  last_name: p.last,
  email: p.email,
  phone: p.phone,
  city: p.city,
  email_consent: p.emailConsent,
  sms_consent: p.smsConsent,
  merged_into: p.mergedInto,
});

/** Delete every decision the matcher has made. Source tables are NOT touched. */
export async function resetCrm(db: SupabaseClient) {
  const steps: Array<[string, string]> = [
    ["journey_enrolment", "enrolment_id"],
    ["identity_review", "review_id"],
    ["fan_source_link", "link_id"],
  ];
  for (const [table, pk] of steps) {
    const { error } = await db.from(table).delete().gte(pk, 0);
    if (error) throw new Error(`Clearing ${table}: ${error.message}`);
  }
  const { error } = await db.from("fan").delete().neq("crm_person_id", "");
  if (error) throw new Error(`Clearing fan: ${error.message}`);
}

export async function loadState(db: SupabaseClient): Promise<MatchState> {
  const [fans, links, reviews] = await Promise.all([
    fetchAll(db, "fan"),
    fetchAll(db, "fan_source_link"),
    fetchAll(db, "identity_review"),
  ]);
  return {
    persons: fans.map(
      (r): PersonState => ({
        id: String(r.crm_person_id),
        first: (r.first_name as string) ?? null,
        last: (r.last_name as string) ?? null,
        city: (r.city as string) ?? null,
        email: (r.email as string) ?? null,
        phone: (r.phone as string) ?? null,
        emailConsent: Boolean(r.email_consent),
        smsConsent: Boolean(r.sms_consent),
        mergedInto: (r.merged_into as string) ?? null,
      }),
    ),
    links: links.map(
      (r): LinkState => ({
        source: r.source_name as SourceName,
        recordId: String(r.source_record_id),
        personId: String(r.crm_person_id),
        method: r.match_method as LinkState["method"],
        confidence: Number(r.match_confidence),
        reviewFlag: Boolean(r.review_flag),
      }),
    ),
    reviews: reviews.map(
      (r): ReviewState => ({
        source: r.source_name as SourceName,
        recordId: String(r.source_record_id),
        personId: String(r.crm_person_id),
        candidateId: (r.candidate_person_id as string) ?? null,
        reason: r.match_reason as ReviewState["reason"],
        confidence: Number(r.confidence),
        status: r.status as ReviewState["status"],
      }),
    ),
  };
}

export async function loadRecords(db: SupabaseClient): Promise<SourceRecord[]> {
  const all: SourceRecord[] = [];
  for (const [table, source] of Object.entries(TABLE_SOURCE)) {
    const rows = await fetchAll(db, table);
    for (const r of rows) all.push(toSourceRecord(source, r));
  }
  return all;
}

export async function runMatching(db: SupabaseClient, opts: { reset?: boolean } = {}) {
  if (opts.reset) await resetCrm(db);

  const [records, existing] = await Promise.all([
    loadRecords(db),
    opts.reset ? Promise.resolve(emptyState()) : loadState(db),
  ]);

  const { state, counts } = resolve(records, existing);

  // Save only what is new or changed.
  const oldPersons = new Map(existing.persons.map((p) => [p.id, JSON.stringify(p)]));
  const changedPersons = state.persons.filter((p) => oldPersons.get(p.id) !== JSON.stringify(p));
  const knownLinks = new Set(existing.links.map((l) => `${l.source}|${l.recordId}`));
  const newLinks = state.links.filter((l) => !knownLinks.has(`${l.source}|${l.recordId}`));
  const newReviews = state.reviews.slice(existing.reviews.length);

  // Order matters: people first, because links and reviews point at them.
  for (let i = 0; i < changedPersons.length; i += 500) {
    const chunk = changedPersons.slice(i, i + 500).map(personRow);
    const { error } = await db.from("fan").upsert(chunk, { onConflict: "crm_person_id" });
    if (error) throw new Error(`Writing fan: ${error.message}`);
  }
  await insertChunks(
    db,
    "fan_source_link",
    newLinks.map((l) => ({
      crm_person_id: l.personId,
      source_name: l.source,
      source_record_id: l.recordId,
      match_method: l.method,
      match_confidence: l.confidence,
      review_flag: l.reviewFlag,
    })),
    "source_name,source_record_id",
  );
  await insertChunks(
    db,
    "identity_review",
    newReviews.map((r) => ({
      source_name: r.source,
      source_record_id: r.recordId,
      crm_person_id: r.personId,
      candidate_person_id: r.candidateId,
      match_reason: r.reason,
      confidence: r.confidence,
      status: r.status,
    })),
    "source_name,source_record_id,match_reason,candidate_person_id",
  );

  const reviewsByReason: Record<string, number> = {};
  for (const r of state.reviews) reviewsByReason[r.reason] = (reviewsByReason[r.reason] ?? 0) + 1;
  const linksByMethod: Record<string, number> = {};
  for (const l of state.links) linksByMethod[l.method] = (linksByMethod[l.method] ?? 0) + 1;

  return {
    this_run_per_pass: counts,
    written: { new_people: state.persons.length - existing.persons.length, changed_people: changedPersons.length - (state.persons.length - existing.persons.length), new_links: newLinks.length, new_reviews: newReviews.length },
    totals: {
      source_records: records.length,
      crm_people: state.persons.filter((p) => !p.mergedInto).length,
      links: state.links.length,
      reviews: state.reviews.length,
    },
    links_by_method: linksByMethod,
    reviews_by_reason: reviewsByReason,
  };
}
