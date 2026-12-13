
-- =====================================================================
-- CLUB360 | journey.sql : the First-Time Ticket Buyer journey
-- Run AFTER schema.sql and views.sql. Safe to run again at any time.
--
-- WHAT IT DOES
--   Finds fans whose FIRST (and only) completed ticket purchase was in the
--   last 60 days, applies the exclusion rules, splits off a 10% control
--   group, and records the decision for each fan in journey_enrolment.
--   NO email is sent: the journey is defined, decided and auditable.
--
-- THE RULES (checked in this order, first match wins)
--   1. Entry:      exactly 1 completed ticket purchase ever, bought in the
--                  last 60 days before the as-of date.
--   2. Exclusion:  active member      -> 'excluded_member'
--   3. Exclusion:  no email consent or no usable email -> 'excluded_no_consent'
--   4. Control:    10% of the rest, picked by a fixed hash of the CRM ID
--                  (the same fan always lands in the same group) -> 'control'
--   5. Everyone else                  -> 'sent'
-- =====================================================================
 
create or replace view v_journey_first_ticket with (security_invoker = true) as
with asof as (
  select value::date as d from app_config where key = 'as_of_date'
),
first_ticket as (
  select i.crm_person_id,
         min(i.source_record_id) as trigger_ticket_id,
         min(i.interaction_date) as purchase_date
  from interaction i
  where i.interaction_type = 'ticket_purchase' and i.is_completed
  group by i.crm_person_id
)
select f.crm_person_id,
       f.first_name,
       f.email,
       f.lifecycle_stage,
       ft.trigger_ticket_id,
       ft.purchase_date,
       ((select d from asof) - ft.purchase_date) as days_since_purchase,
       -- 10% control group: first 8 hex characters of md5(CRM ID), as a number, modulo 10
       (abs(('x' || substr(md5(f.crm_person_id), 1, 8))::bit(32)::bigint) % 10 = 0) as in_control_bucket,
       case
         when f.lifecycle_stage = 'member'                 then 'excluded_member'
         when not f.reachable_by_email                     then 'excluded_no_consent'
         when abs(('x' || substr(md5(f.crm_person_id), 1, 8))::bit(32)::bigint) % 10 = 0 then 'control'
         else 'sent'
       end as planned_status
from v_fan_profile f
join first_ticket ft on ft.crm_person_id = f.crm_person_id
where f.ticket_purchases = 1
  and ft.purchase_date <= (select d from asof)
  and ft.purchase_date >= (select d from asof) - 60;
 
-- Writes the decisions. A fan can enter only once (unique constraint), so
-- running it again never creates duplicates.
create or replace function enrol_first_ticket_buyers()
returns table (status text, fans bigint)
language plpgsql
as $$
begin
  insert into journey_enrolment (journey_key, crm_person_id, trigger_ticket_id, status)
  select 'first_time_ticket_buyer', v.crm_person_id, v.trigger_ticket_id, v.planned_status
  from v_journey_first_ticket v
  on conflict (journey_key, crm_person_id) do nothing;
 
  return query
  select e.status, count(*)
  from journey_enrolment e
  where e.journey_key = 'first_time_ticket_buyer'
  group by e.status
  order by e.status;
end;
$$;
 
-- Same security model as the rest of the CRM: server only, never the public key.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on v_journey_first_ticket from anon;
    revoke execute on function enrol_first_ticket_buyers() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on v_journey_first_ticket from authenticated;
    revoke execute on function enrol_first_ticket_buyers() from authenticated;
  end if;
end $$;
revoke execute on function enrol_first_ticket_buyers() from public;
grant select on v_journey_first_ticket to service_role;
grant execute on function enrol_first_ticket_buyers() to service_role;
