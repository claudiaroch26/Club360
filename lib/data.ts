import { supabaseAdmin } from "./supabase-admin";

/**
 * All the questions the screens ask the database.
 * Server-side only: the secret key never reaches the browser.
 * Every number comes from the SQL views in supabase/views.sql, never calculated by hand here.
 */

export interface FanProfile {
  crm_person_id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  email_consent: boolean;
  sms_consent: boolean;
  created_at: string;
  frequency: number;
  monetary: number;
  recency_days: number | null;
  last_activity: string | null;
  ticket_purchases: number;
  merch_purchases: number;
  experiences: number;
  memberships: number;
  matches_attended: number;
  lifecycle_stage: string;
  has_usable_email: boolean;
  has_usable_phone: boolean;
  reachable_by_email: boolean;
  reachable_by_sms: boolean;
}

export interface Interaction {
  interaction_id: string;
  interaction_type: string;
  interaction_date: string;
  source_name: string;
  source_record_id: string;
  amount: number;
  is_completed: boolean;
  detail: string | null;
}

export interface SegmentRow {
  segment_id: number;
  name: string;
  description: string | null;
  channel: "email" | "sms";
  criteria: Record<string, unknown>;
  marketing_action: string | null;
}

function ok<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

// ------------------------------------------------------------ dashboard
export async function getDashboard() {
  const db = supabaseAdmin();
  const [summary, lifecycle, revenue, recent] = await Promise.all([
    db.from("v_dashboard_summary").select("*").single(),
    db.from("v_lifecycle_counts").select("*"),
    db.from("v_revenue_by_source").select("*").order("revenue", { ascending: false }),
    db.from("v_recent_activity").select("*"),
  ]);
  return {
    summary: ok(summary, "Dashboard summary") as {
      total_fans: number;
      active_customers: number;
      members: number;
      total_revenue: number;
      avg_spend_per_customer: number;
      avg_purchases_per_customer: number;
      avg_recency_days: number;
      reachable_by_email: number;
    },
    lifecycle: ok(lifecycle, "Lifecycle counts") as Array<{ lifecycle_stage: string; fans: number }>,
    revenue: ok(revenue, "Revenue by source") as Array<{ source_name: string; revenue: number; purchases: number }>,
    recent: ok(recent, "Recent activity") as Array<{
      interaction_date: string;
      interaction_type: string;
      detail: string | null;
      amount: number;
      source_name: string;
      crm_person_id: string;
      first_name: string | null;
      last_name: string | null;
    }>,
  };
}

// ------------------------------------------------------------ fans list
export const PAGE_SIZE = 25;
export const STAGES = ["member", "repeat_customer", "customer", "lapsed", "prospect"] as const;

export async function listFans(opts: { q?: string; stage?: string; page?: number }) {
  const db = supabaseAdmin();
  const page = Math.max(1, opts.page ?? 1);
  let query = db.from("v_fan_profile").select("*", { count: "exact" });

  // Keep only letters, numbers, spaces and a few symbols, so the search text can never alter the query.
  const clean = (opts.q ?? "").replace(/[^\p{L}\p{N}@._\- ]/gu, "").trim().slice(0, 60);
  for (const term of clean.split(/\s+/).filter(Boolean)) {
    query = query.or(
      `first_name.ilike.*${term}*,last_name.ilike.*${term}*,email.ilike.*${term}*,crm_person_id.ilike.*${term}*`,
    );
  }
  if (opts.stage && (STAGES as readonly string[]).includes(opts.stage)) {
    query = query.eq("lifecycle_stage", opts.stage);
  }
  const res = await query
    .order("last_activity", { ascending: false, nullsFirst: false })
    .order("crm_person_id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (res.error) throw new Error(`Fans list: ${res.error.message}`);
  return { rows: (res.data ?? []) as FanProfile[], total: res.count ?? 0, page, search: clean };
}

// ------------------------------------------------------------ one fan
export async function getFanPage(id: string) {
  const db = supabaseAdmin();
  const fan = await db.from("fan").select("crm_person_id, merged_into").eq("crm_person_id", id).maybeSingle();
  const base = ok(fan, "Fan lookup");
  if (!base) return { status: "not_found" as const };
  if (base.merged_into) return { status: "merged" as const, mergedInto: base.merged_into as string };

  const [profile, interactions, links, reviewsOwn, reviewsAsCandidate] = await Promise.all([
    db.from("v_fan_profile").select("*").eq("crm_person_id", id).single(),
    db.from("interaction").select("*").eq("crm_person_id", id).order("interaction_date", { ascending: false }).order("interaction_id"),
    db.from("fan_source_link").select("*").eq("crm_person_id", id).order("source_name").order("source_record_id"),
    db.from("identity_review").select("*").eq("crm_person_id", id),
    db.from("identity_review").select("*").eq("candidate_person_id", id),
  ]);

  const linkRows = ok(links, "Source links") as Array<{
    source_name: string;
    source_record_id: string;
    match_method: string;
    match_confidence: number;
    review_flag: boolean;
  }>;

  // Original source records, exactly as they arrived
  const idsFor = (source: string) => linkRows.filter((l) => l.source_name === source).map((l) => l.source_record_id);
  const fetchSource = async (table: string, key: string, source: string) => {
    const ids = idsFor(source);
    if (ids.length === 0) return [];
    return ok(await db.from(table).select("*").in(key, ids).order(key), `Source ${table}`) as Record<string, unknown>[];
  };
  const [ticketing, membership, merchandise, experiences] = await Promise.all([
    fetchSource("source_ticketing", "ticket_id", "ticketing"),
    fetchSource("source_membership", "membership_id", "membership"),
    fetchSource("source_merchandise", "transaction_id", "merchandise"),
    fetchSource("source_experiences", "booking_id", "experiences"),
  ]);

  // A flagged match has the same person as owner AND candidate, so de-duplicate by review ID.
  const reviewRows = [
    ...new Map(
      [
        ...(ok(reviewsOwn, "Reviews") as Array<Record<string, unknown>>),
        ...(ok(reviewsAsCandidate, "Reviews") as Array<Record<string, unknown>>),
      ].map((r) => [r.review_id, r]),
    ).values(),
  ];

  return {
    status: "ok" as const,
    profile: ok(profile, "Fan profile") as FanProfile,
    interactions: ok(interactions, "Interactions") as Interaction[],
    links: linkRows,
    sourceRecords: { ticketing, membership, merchandise, experiences },
    reviews: reviewRows as Array<{
      review_id: number;
      source_name: string;
      source_record_id: string;
      crm_person_id: string;
      candidate_person_id: string | null;
      match_reason: string;
      confidence: number;
      status: string;
    }>,
  };
}

// ------------------------------------------------------------ segments
export async function getSegments() {
  const db = supabaseAdmin();
  const [segments, summary] = await Promise.all([
    db.from("segment").select("*").order("segment_id"),
    db.from("v_dashboard_summary").select("total_fans").single(),
  ]);
  const rows = ok(segments, "Segments") as SegmentRow[];
  const totalFans = (ok(summary, "Summary") as { total_fans: number }).total_fans;
  const counted = await Promise.all(
    rows.map(async (s) => {
      const c = await db.rpc("segment_count", { p_segment_id: s.segment_id });
      return { ...s, count: Number(ok(c, `Count for ${s.name}`)) };
    }),
  );
  return { segments: counted, totalFans };
}

/** The audience of one segment, with only the fields a campaign needs. */
export async function getSegmentExport(segmentId: number) {
  const db = supabaseAdmin();
  const seg = await db.from("segment").select("*").eq("segment_id", segmentId).maybeSingle();
  const segment = ok(seg, "Segment") as SegmentRow | null;
  if (!segment) return null;

  const rows: Array<{ crm_person_id: string; first_name: string | null; email: string | null; phone: string | null }> = [];
  for (let from = 0; ; from += 1000) {
    const res = await db
      .rpc("segment_audience", { p_criteria: segment.criteria, p_channel: segment.channel })
      .range(from, from + 999);
    const page = ok(res, "Segment audience") as typeof rows;
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return { segment, rows };
}

// ------------------------------------------------------------ data quality
export async function getDataQuality() {
  const db = supabaseAdmin();
  const [quality, identity] = await Promise.all([
    db.from("v_data_quality").select("*").order("sort_order"),
    db.from("v_identity_summary").select("*").order("kind").order("key"),
  ]);
  return {
    metrics: ok(quality, "Data quality") as Array<{ sort_order: number; metric: string; label: string; numerator: number; denominator: number }>,
    identity: ok(identity, "Identity summary") as Array<{ kind: string; key: string; n: number }>,
  };
}
