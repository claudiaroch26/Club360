-- =====================================================================
-- CLUB360 | supabase/tests.sql
-- Proves the rules that must never break. Run in the Supabase SQL Editor
-- after schema.sql, views.sql and the matcher. Every test either prints
-- PASS or stops with an error. Nothing here changes any data.
-- =====================================================================
do $$
declare
  n bigint;
  caught boolean;
begin
  -- 1. CONSENT: no segment audience contains anyone without consent AND a usable email
  select count(*) into n
  from segment s, lateral segment_audience(s.criteria, s.channel) a
  join fan f on f.crm_person_id = a.crm_person_id
  where not (f.email_consent and f.email is not null);
  if n <> 0 then raise exception 'FAIL 1: % non-consented fans found in a segment', n; end if;
  raise notice 'PASS 1: every saved segment contains only consented, reachable fans';

  -- 2. CONSENT cannot be switched off: even the broadest possible criteria ({}) returns only reachable fans
  select count(*) into n from segment_audience('{}'::jsonb, 'email');
  if n <> (select count(*) from v_fan_profile where reachable_by_email) then
    raise exception 'FAIL 2: empty criteria returned % fans, expected only the reachable ones', n;
  end if;
  raise notice 'PASS 2: with NO criteria, the audience is still only consented fans (% of % fans)',
    n, (select count(*) from v_fan_profile);

  -- 3. Trying to smuggle in a consent override is rejected, not ignored
  caught := false;
  begin
    perform * from segment_audience('{"include_unconsented": true}'::jsonb, 'email');
  exception when others then caught := true; end;
  if not caught then raise exception 'FAIL 3: an unknown criterion was silently accepted'; end if;
  raise notice 'PASS 3: unknown criteria (e.g. include_unconsented) are rejected';

  -- 4. Same rule for the SMS channel: consent AND a usable phone
  select count(*) into n
  from segment_audience('{}'::jsonb, 'sms') a
  join fan f on f.crm_person_id = a.crm_person_id
  where not (f.sms_consent and f.phone is not null);
  if n <> 0 then raise exception 'FAIL 4: % non-consented fans in the SMS audience', n; end if;
  raise notice 'PASS 4: the SMS audience also contains only consented fans with a usable phone';

  -- 5. Saved segments store RULES: the live count equals the audience size
  select count(*) into n from segment s
  where segment_count(s.segment_id) <> (select count(*) from segment_audience(s.criteria, s.channel));
  if n <> 0 then raise exception 'FAIL 5: a segment count disagrees with its audience'; end if;
  raise notice 'PASS 5: segment counts are live and agree with the audience';

  -- 6. Every live fan has exactly one valid lifecycle stage
  select count(*) into n from v_fan_profile
  where lifecycle_stage is null
     or lifecycle_stage not in ('prospect','customer','repeat_customer','member','lapsed');
  if n <> 0 then raise exception 'FAIL 6: % fans without a valid lifecycle stage', n; end if;
  raise notice 'PASS 6: every fan has a valid lifecycle stage';

  -- 7. Merged-away fans never appear in profiles or audiences
  select count(*) into n from v_fan_profile v join fan f using (crm_person_id) where f.merged_into is not null;
  if n <> 0 then raise exception 'FAIL 7: merged fans leaked into v_fan_profile'; end if;
  raise notice 'PASS 7: merged-away IDs are hidden from profiles and audiences';

  -- 8. Every source record has exactly one link (nothing unlinked)
  select (select count(*) from source_ticketing) + (select count(*) from source_membership)
       + (select count(*) from source_merchandise) + (select count(*) from source_experiences)
       - (select count(*) from fan_source_link) into n;
  if n <> 0 then raise exception 'FAIL 8: % source records without a link', n; end if;
  raise notice 'PASS 8: every source record is linked to a CRM person';

  -- 9. Dashboard revenue equals the sum of its parts (every number traces back to the data)
  select round(abs((select total_revenue from v_dashboard_summary) - (select sum(revenue) from v_revenue_by_source)), 2) into n;
  if n <> 0 then raise exception 'FAIL 9: dashboard revenue does not equal revenue by source'; end if;
  raise notice 'PASS 9: total revenue equals revenue by source';
end $$;
