-- =====================================================================
-- CLUB360 | supabase/views.sql
-- Everything derived from the data lives here, calculated live, never typed in:
--   interaction     every thing a fan did, from every source, on one timeline
--   v_fan_profile   derived attributes (recency, frequency, value...) + lifecycle + reachability
--   v_data_quality  the six data-quality numbers, each with its denominator
--   segment_audience()  the segment engine, with consent enforced INSIDE the query
-- Safe to run again at any time (create or replace).
-- Run in Supabase after schema.sql: SQL Editor > New query > paste > Run.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. INTERACTION: one row per thing that happened, attached to the CRM person ID.
--    The source tables are joined ONLY through fan_source_link (the link is the decision).
-- ---------------------------------------------------------------------
create or replace view interaction with (security_invoker = true) as
-- ticket purchases (cancelled and refunded ones are kept, but flagged is_completed = false)
select 'ticketing:' || t.ticket_id || ':purchase' as interaction_id,
       l.crm_person_id,
       'ticket_purchase'::text as interaction_type,
       t.purchase_date as interaction_date,
       'ticketing'::text as source_name,
       t.ticket_id as source_record_id,
       t.amount::numeric as amount,
       (t.status = 'completed') as is_completed,
       t.match_date,
       null::boolean as membership_active,
       t.match_name as detail
from source_ticketing t
join fan_source_link l on l.source_name = 'ticketing' and l.source_record_id = t.ticket_id
union all
-- match attendance (only for completed tickets marked attended)
select 'ticketing:' || t.ticket_id || ':attendance',
       l.crm_person_id,
       'match_attendance',
       t.match_date,
       'ticketing',
       t.ticket_id,
       0::numeric,
       true,
       t.match_date,
       null::boolean,
       t.match_name
from source_ticketing t
join fan_source_link l on l.source_name = 'ticketing' and l.source_record_id = t.ticket_id
where t.status = 'completed' and t.attendance_status = 'attended'
union all
select 'membership:' || m.membership_id || ':start',
       l.crm_person_id,
       'membership_start',
       m.start_date,
       'membership',
       m.membership_id,
       m.amount::numeric,
       (m.status <> 'cancelled'),
       null::date,
       (m.status = 'active'
          and m.renewal_date >= (select value::date from app_config where key = 'as_of_date')),
       m.membership_type
from source_membership m
join fan_source_link l on l.source_name = 'membership' and l.source_record_id = m.membership_id
union all
select 'merchandise:' || g.transaction_id || ':purchase',
       l.crm_person_id,
       'merchandise_purchase',
       g.purchase_date,
       'merchandise',
       g.transaction_id,
       g.amount::numeric,
       (g.status = 'completed'),
       null::date,
       null::boolean,
       g.product || ' (' || coalesce(g.channel, '?') || ')'
from source_merchandise g
join fan_source_link l on l.source_name = 'merchandise' and l.source_record_id = g.transaction_id
union all
select 'experiences:' || e.booking_id || ':booking',
       l.crm_person_id,
       'experience_booking',
       e.booking_date,
       'experiences',
       e.booking_id,
       e.amount::numeric,
       true,
       null::date,
       null::boolean,
       e.experience_type
from source_experiences e
join fan_source_link l on l.source_name = 'experiences' and l.source_record_id = e.booking_id;

-- ---------------------------------------------------------------------
-- 2. V_FAN_PROFILE: derived attributes, lifecycle stage and reachability.
--
-- LIFECYCLE RULES (first rule that matches wins):
--   member           has an ACTIVE membership (status active and renewal date not passed)
--   lapsed           has at least 1 completed transaction, but NO activity in the last 12 months
--   repeat_customer  2 or more completed transactions
--   customer         exactly 1 completed transaction
--   prospect         no completed transaction
-- A "transaction" = completed ticket purchase, completed merchandise purchase,
-- membership, or experience booking. "Activity" = any of those, or attending a match.
-- ---------------------------------------------------------------------
create or replace view v_fan_profile with (security_invoker = true) as
with asof as (
  select value::date as d from app_config where key = 'as_of_date'
),
m as (
  select i.crm_person_id,
         count(*) filter (where i.interaction_type = 'ticket_purchase' and i.is_completed)       as ticket_purchases,
         count(*) filter (where i.interaction_type = 'merchandise_purchase' and i.is_completed)  as merch_purchases,
         count(*) filter (where i.interaction_type = 'experience_booking')                       as experiences,
         count(*) filter (where i.interaction_type = 'membership_start' and i.is_completed)      as memberships,
         count(*) filter (where i.interaction_type = 'match_attendance')                         as matches_attended,
         coalesce(sum(i.amount) filter (where i.interaction_type <> 'match_attendance' and i.is_completed), 0) as total_spend,
         max(i.interaction_date) filter (where i.is_completed)                                   as last_activity,
         bool_or(coalesce(i.membership_active, false))                                           as is_member
  from interaction i
  group by i.crm_person_id
),
x as (
  select f.*,
         coalesce(m.ticket_purchases, 0) as ticket_purchases,
         coalesce(m.merch_purchases, 0)  as merch_purchases,
         coalesce(m.experiences, 0)      as experiences,
         coalesce(m.memberships, 0)      as memberships,
         coalesce(m.matches_attended, 0) as matches_attended,
         coalesce(m.total_spend, 0)      as total_spend,
         m.last_activity,
         coalesce(m.is_member, false)    as is_member,
         coalesce(m.ticket_purchases, 0) + coalesce(m.merch_purchases, 0)
           + coalesce(m.experiences, 0) + coalesce(m.memberships, 0) as frequency
  from fan f
  left join m on m.crm_person_id = f.crm_person_id
  where f.merged_into is null
)
select x.crm_person_id,
       x.first_name,
       x.last_name,
       x.email,
       x.phone,
       x.city,
       x.email_consent,
       x.sms_consent,
       x.created_at,
       -- derived customer attributes (RFM and friends)
       x.frequency,                                  -- F: number of purchases
       x.total_spend as monetary,                    -- M: total spending
       (select d from asof) - x.last_activity as recency_days,   -- R: days since last activity
       x.last_activity,
       x.ticket_purchases,
       x.merch_purchases,
       x.experiences,
       x.memberships,
       x.matches_attended,
       -- lifecycle
       case
         when x.is_member then 'member'
         when x.frequency >= 1 and x.last_activity < ((select d from asof) - interval '12 months')::date then 'lapsed'
         when x.frequency >= 2 then 'repeat_customer'
         when x.frequency = 1 then 'customer'
         else 'prospect'
       end as lifecycle_stage,
       -- reachability: a usable address AND consent for that channel
       (x.email is not null)                         as has_usable_email,
       (x.phone is not null)                         as has_usable_phone,
       (x.email_consent and x.email is not null)     as reachable_by_email,
       (x.sms_consent and x.phone is not null)       as reachable_by_sms
from x;

-- ---------------------------------------------------------------------
-- 3. V_DATA_QUALITY: six numbers, each with its denominator.
-- ---------------------------------------------------------------------
create or replace view v_data_quality with (security_invoker = true) as
with asof as (select value::date as d from app_config where key = 'as_of_date'),
p as (select * from v_fan_profile),
total as (select count(*) as n from p)
select 1 as sort_order, 'usable_email'::text as metric,
       'Contacts with a usable email address'::text as label,
       (select count(*) from p where has_usable_email) as numerator,
       (select n from total) as denominator
union all
select 2, 'marketing_consent', 'Contacts with marketing consent (email or SMS)',
       (select count(*) from p where email_consent or sms_consent),
       (select n from total)
union all
-- numerator = merged, denominator = found. "Found" = every possible duplicate the matcher flagged.
select 3, 'duplicates_merged', 'Duplicates found and merged (merged of found)',
       (select count(*) from fan where merged_into is not null),
       (select count(*) from identity_review where candidate_person_id is not null)
union all
-- records the matcher could not place with confidence, out of all source records
select 4, 'unresolved_records', 'Source records left unresolved',
       (select count(distinct (source_name, source_record_id)) from identity_review
         where status = 'pending' and match_reason in ('name_only', 'name_city', 'bridge')),
       (select count(*) from fan_source_link)
union all
select 5, 'no_interaction_24m', 'Contacts with no interaction in the last 24 months',
       (select count(*) from p where last_activity is null
          or last_activity < ((select d from asof) - interval '24 months')::date),
       (select n from total)
union all
select 6, 'unreachable', 'Contacts reachable on no channel (no consented, usable email or phone)',
       (select count(*) from p where not reachable_by_email and not reachable_by_sms),
       (select n from total);

-- ---------------------------------------------------------------------
-- 4. SEGMENT ENGINE
--
-- A segment is saved as RULES (JSON), never as a list of people. This function turns
-- the rules into an audience every time it is called, so counts are always live.
--
-- >>> CONSENT IS HARD-CODED HERE. <<<
-- The WHERE clause below always requires consent AND a usable address for the channel.
-- No criteria value can switch it off, and the export uses this same function.
--
-- Supported criteria (anything else is rejected, never silently ignored):
--   bought_ticket_for_played_match : true   completed ticket for a match already played
--   no_attendance_within_months    : N      no attended match in the last N months
--   min_matches_attended           : N      attended at least N matches ...
--   attended_within_months         : M      ... within the last M months (default: ever)
--   no_merch_within_months         : N      no completed merchandise purchase in the last N months
--   lifecycle_in                   : [...]  lifecycle stage is one of these
--   min_total_spend                : X      total spend at least X euros
-- ---------------------------------------------------------------------
create or replace function segment_audience(p_criteria jsonb, p_channel text default 'email')
returns table (crm_person_id text, first_name text, last_name text, email text, phone text)
language plpgsql
stable
as $$
declare
  k text;
  asof date := (select value::date from app_config where key = 'as_of_date');
  allowed text[] := array[
    'bought_ticket_for_played_match', 'no_attendance_within_months', 'min_matches_attended',
    'attended_within_months', 'no_merch_within_months', 'lifecycle_in', 'min_total_spend'];
begin
  if p_channel not in ('email', 'sms') then
    raise exception 'Unknown channel: %', p_channel;
  end if;
  for k in select jsonb_object_keys(p_criteria) loop
    if not (k = any(allowed)) then
      raise exception 'Unknown segment criterion: %', k;
    end if;
  end loop;

  return query
  select f.crm_person_id, f.first_name, f.last_name, f.email, f.phone
  from v_fan_profile f
  where
    -- HARD-CODED CONSENT AND REACHABILITY RULE (cannot be turned off by criteria)
    case when p_channel = 'sms' then f.reachable_by_sms else f.reachable_by_email end

    and (not (p_criteria ? 'bought_ticket_for_played_match')
         or coalesce((p_criteria ->> 'bought_ticket_for_played_match')::boolean, false) = false
         or exists (select 1 from interaction i
                    where i.crm_person_id = f.crm_person_id and i.interaction_type = 'ticket_purchase'
                      and i.is_completed and i.match_date < asof))

    and (not (p_criteria ? 'no_attendance_within_months')
         or not exists (select 1 from interaction i
                        where i.crm_person_id = f.crm_person_id and i.interaction_type = 'match_attendance'
                          and i.interaction_date >= (asof - make_interval(months => (p_criteria ->> 'no_attendance_within_months')::int))::date
                          and i.interaction_date < asof))

    and (not (p_criteria ? 'min_matches_attended')
         or (select count(*) from interaction i
             where i.crm_person_id = f.crm_person_id and i.interaction_type = 'match_attendance'
               and i.interaction_date < asof
               and i.interaction_date >= (asof - make_interval(months => coalesce((p_criteria ->> 'attended_within_months')::int, 1200)))::date
            ) >= (p_criteria ->> 'min_matches_attended')::int)

    and (not (p_criteria ? 'no_merch_within_months')
         or not exists (select 1 from interaction i
                        where i.crm_person_id = f.crm_person_id and i.interaction_type = 'merchandise_purchase'
                          and i.is_completed
                          and i.interaction_date >= (asof - make_interval(months => (p_criteria ->> 'no_merch_within_months')::int))::date))

    and (not (p_criteria ? 'lifecycle_in')
         or f.lifecycle_stage in (select jsonb_array_elements_text(p_criteria -> 'lifecycle_in')))

    and (not (p_criteria ? 'min_total_spend')
         or f.monetary >= (p_criteria ->> 'min_total_spend')::numeric);
end;
$$;

-- Live count for a saved segment
create or replace function segment_count(p_segment_id bigint)
returns bigint
language sql
stable
as $$
  select count(*) from segment s, lateral segment_audience(s.criteria, s.channel) a
  where s.segment_id = p_segment_id;
$$;

-- ---------------------------------------------------------------------
-- 5. THE TWO SEGMENTS (saved as rules)
-- ---------------------------------------------------------------------
insert into segment (name, description, channel, criteria, marketing_action) values
(
  'Lapsed Ticket Buyers',
  'Fans who bought a ticket for a match that has been played, but have not attended any match in the last 9 months. Must have email consent and a usable email.',
  'email',
  '{"bought_ticket_for_played_match": true, "no_attendance_within_months": 9}'::jsonb,
  'Send a personalised match invitation to encourage them to return.'
),
(
  'Engaged Fans Without Merchandise',
  'Fans who attended at least 3 matches in the last 6 months and have bought no merchandise in the last 12 months. Must have email consent and a usable email.',
  'email',
  '{"min_matches_attended": 3, "attended_within_months": 6, "no_merch_within_months": 12}'::jsonb,
  'Recommend official club merchandise.'
)
on conflict (name) do update set
  description = excluded.description,
  channel = excluded.channel,
  criteria = excluded.criteria,
  marketing_action = excluded.marketing_action;

-- ---------------------------------------------------------------------
-- 6. SUMMARY VIEWS FOR THE SCREENS (every number on screen comes from here)
-- ---------------------------------------------------------------------
create or replace view v_dashboard_summary with (security_invoker = true) as
select count(*)                                                                       as total_fans,
       count(*) filter (where lifecycle_stage in ('customer', 'repeat_customer', 'member')) as active_customers,
       count(*) filter (where lifecycle_stage = 'member')                             as members,
       coalesce(sum(monetary), 0)                                                     as total_revenue,
       coalesce(round(avg(monetary) filter (where frequency > 0), 2), 0)              as avg_spend_per_customer,
       coalesce(round(avg(frequency) filter (where frequency > 0), 1), 0)             as avg_purchases_per_customer,
       coalesce(round(avg(recency_days) filter (where last_activity is not null)), 0) as avg_recency_days,
       count(*) filter (where reachable_by_email)                                     as reachable_by_email
from v_fan_profile;

create or replace view v_lifecycle_counts with (security_invoker = true) as
select lifecycle_stage, count(*) as fans
from v_fan_profile
group by lifecycle_stage;

create or replace view v_revenue_by_source with (security_invoker = true) as
select i.source_name, round(sum(i.amount), 2) as revenue, count(*) as purchases
from interaction i
where i.is_completed and i.interaction_type <> 'match_attendance'
group by i.source_name;

create or replace view v_recent_activity with (security_invoker = true) as
select i.interaction_date, i.interaction_type, i.detail, i.amount, i.source_name,
       f.crm_person_id, f.first_name, f.last_name
from interaction i
join fan f on f.crm_person_id = i.crm_person_id
where i.is_completed
order by i.interaction_date desc, i.interaction_id
limit 12;

-- How the matcher resolved things (feeds the Identity Resolution panel)
create or replace view v_identity_summary with (security_invoker = true) as
select 'link_method'::text as kind, match_method as key, count(*) as n
from fan_source_link group by match_method
union all
select 'review_reason', match_reason || ' (' || status || ')', count(*)
from identity_review group by match_reason, status;

-- ---------------------------------------------------------------------
-- 7. PERMISSIONS (server role only; the public key sees nothing)
-- ---------------------------------------------------------------------
-- The public (anon / logged-in) roles must see nothing.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on interaction, v_fan_profile, v_data_quality, v_dashboard_summary, v_lifecycle_counts, v_revenue_by_source, v_recent_activity, v_identity_summary from anon;
    revoke execute on function segment_audience(jsonb, text), segment_count(bigint) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on interaction, v_fan_profile, v_data_quality, v_dashboard_summary, v_lifecycle_counts, v_revenue_by_source, v_recent_activity, v_identity_summary from authenticated;
    revoke execute on function segment_audience(jsonb, text), segment_count(bigint) from authenticated;
  end if;
end $$;

grant select on interaction, v_fan_profile, v_data_quality, v_dashboard_summary, v_lifecycle_counts,
  v_revenue_by_source, v_recent_activity, v_identity_summary to service_role;
grant execute on function segment_audience(jsonb, text) to service_role;
grant execute on function segment_count(bigint) to service_role;
