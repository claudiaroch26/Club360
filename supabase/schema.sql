-- =====================================================================
-- CLUB360 | Madrid Tigers | supabase/schema.sql  (v2)
-- Run in Supabase: SQL Editor > New query > paste > Run.
-- All data is fictional and synthetic.
-- Normalisation is done in TypeScript (src/lib/normalise.ts), NOT here.
-- Later step adds supabase/views.sql (interaction, metrics, lifecycle, segments).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. CONFIG: one fixed "today" so segment counts are predictable
-- ---------------------------------------------------------------------
create table if not exists app_config (
  key   text primary key,
  value text not null
);
insert into app_config (key, value) values ('as_of_date', '2026-12-11')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 1. FAN: the unified CRM person
-- ---------------------------------------------------------------------
create sequence if not exists fan_seq start 1;

create table if not exists fan (
  crm_person_id text primary key
                default ('CRM-' || lpad(nextval('fan_seq')::text, 6, '0')),
  first_name    text,
  last_name     text,
  email         text,               -- normalised primary email
  phone         text,               -- normalised primary phone
  city          text,
  email_consent boolean not null default false,
  sms_consent   boolean not null default false,
  created_at    timestamptz not null default now(),
  merged_into   text references fan (crm_person_id),
  constraint fan_not_self_merged check (merged_into is null or merged_into <> crm_person_id)
);
-- Lifecycle stage is NOT stored here: it is calculated in a view (step 2)
-- so it can never be out of date or inconsistent.

-- Rule 1 guarantee: one live person per email. Merged-away rows are exempt.
create unique index if not exists fan_email_unique_live
  on fan (email) where email is not null and merged_into is null;
create index if not exists fan_phone_idx on fan (phone);

-- ---------------------------------------------------------------------
-- 2. SOURCE TABLES: raw data as received. Never edited by the matcher.
--    *_norm columns hold the normalised copy; NULL means unusable.
-- ---------------------------------------------------------------------
create table if not exists source_ticketing (
  ticket_id         text primary key,          -- original source ID
  first_name        text,
  last_name         text,
  city              text,
  email             text,
  email_norm        text,                       -- filled by the loader (normalise.ts)
  phone             text,
  phone_norm        text,                       -- filled by the loader (normalise.ts)
  email_consent     boolean,                   -- NULL = unknown (treated as no)
  sms_consent       boolean,
  purchase_date     date not null,
  match_name        text,
  match_date        date,
  ticket_type       text check (ticket_type in ('single','season')),
  amount            numeric(10,2) not null default 0,
  status            text not null check (status in ('completed','cancelled','refunded')),
  attendance_status text check (attendance_status in ('attended','no_show','upcoming'))
);

create table if not exists source_membership (
  membership_id   text primary key,
  first_name      text,
  last_name       text,
  city            text,
  email           text,
  email_norm        text,                       -- filled by the loader (normalise.ts)
  phone           text,
  phone_norm        text,                       -- filled by the loader (normalise.ts)
  email_consent   boolean,
  sms_consent     boolean,
  membership_type text check (membership_type in ('Basic','Premium','VIP')),
  start_date      date not null,
  renewal_date    date,
  status          text not null check (status in ('active','expired','cancelled')),
  amount          numeric(10,2) not null default 0
);

create table if not exists source_merchandise (
  transaction_id text primary key,
  first_name     text,
  last_name      text,
  city           text,
  email          text,
  email_norm        text,                       -- filled by the loader (normalise.ts)
  phone          text,
  phone_norm        text,                       -- filled by the loader (normalise.ts)
  email_consent  boolean,
  sms_consent    boolean,
  purchase_date  date not null,
  product        text,
  amount         numeric(10,2) not null default 0,
  channel        text check (channel in ('online','store')),
  status         text not null check (status in ('completed','cancelled','refunded'))
);

-- Experiences: deliberately NO email column and NO consent columns.
create table if not exists source_experiences (
  booking_id      text primary key,
  ticket_id       text,                        -- may be NULL; not a hard FK on purpose
  first_name      text,
  last_name       text,
  city            text,
  phone           text,
  phone_norm        text,                       -- filled by the loader (normalise.ts)
  booking_date    date not null,
  experience_type text check (experience_type in ('Stadium Tour','VIP Experience','Museum Visit')),
  amount          numeric(10,2) not null default 0
);

create index if not exists st_email_idx on source_ticketing (email_norm);
create index if not exists st_phone_idx on source_ticketing (phone_norm);
create index if not exists sm_email_idx on source_membership (email_norm);
create index if not exists sm_phone_idx on source_membership (phone_norm);
create index if not exists sg_email_idx on source_merchandise (email_norm);
create index if not exists sg_phone_idx on source_merchandise (phone_norm);
create index if not exists se_phone_idx on source_experiences (phone_norm);
create index if not exists se_ticket_idx on source_experiences (ticket_id);

-- ---------------------------------------------------------------------
-- 3. FAN_SOURCE_LINK: audit trail. One row per source record, always.
-- ---------------------------------------------------------------------
create table if not exists fan_source_link (
  link_id             bigint generated always as identity primary key,
  crm_person_id       text not null references fan (crm_person_id),
  source_name         text not null check (source_name in
                        ('ticketing','membership','merchandise','experiences')),
  source_record_id    text not null,
  match_method        text not null check (match_method in
                        ('email_exact','ticket_id','phone_exact',
                         'phone_diff_email','new_person','manual_merge')),
  match_confidence    numeric(3,2) not null check (match_confidence between 0 and 1),
  review_flag         boolean not null default false,
  created_at          timestamptz not null default now(),
  -- This line makes the matcher repeatable: a record can only be linked once.
  unique (source_name, source_record_id)
);
create index if not exists link_person_idx on fan_source_link (crm_person_id);

-- ---------------------------------------------------------------------
-- 4. IDENTITY_REVIEW: queue of uncertain decisions for a human
-- ---------------------------------------------------------------------
create table if not exists identity_review (
  review_id           bigint generated always as identity primary key,
  source_name         text not null,
  source_record_id    text not null,
  crm_person_id       text not null references fan (crm_person_id),  -- where the record sits now
  candidate_person_id text references fan (crm_person_id),           -- possible duplicate (NULL if none)
  match_reason        text not null check (match_reason in
                        ('phone_diff_email','name_city','bridge','name_only')),
  confidence          numeric(3,2) not null check (confidence between 0 and 1),
  status              text not null default 'pending'
                        check (status in ('pending','merged','kept_separate')),
  created_at          timestamptz not null default now(),
  reviewed_at         timestamptz,
  -- Repeat runs cannot create the same review twice.
  unique (source_name, source_record_id, match_reason, candidate_person_id)
);

-- ---------------------------------------------------------------------
-- 5. SEGMENT: saved RULES, never saved lists of people
-- ---------------------------------------------------------------------
create table if not exists segment (
  segment_id       bigint generated always as identity primary key,
  name             text not null unique,
  description      text,
  channel          text not null default 'email' check (channel in ('email','sms')),
  criteria         jsonb not null,
  marketing_action text,
  created_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 6. JOURNEY_ENROLMENT: who entered the First-Time Ticket Buyer journey
-- ---------------------------------------------------------------------
create table if not exists journey_enrolment (
  enrolment_id     bigint generated always as identity primary key,
  journey_key      text not null,
  crm_person_id    text not null references fan (crm_person_id),
  trigger_ticket_id text,
  status           text not null check (status in
                     ('sent','control','excluded_member','excluded_no_consent')),
  created_at       timestamptz not null default now(),
  unique (journey_key, crm_person_id)       -- a fan enters a journey only once
);

-- ---------------------------------------------------------------------
-- 7. SECURITY: lock every table to the public (anon) key.
--    Only the server, using the service role key, can read or write.
-- ---------------------------------------------------------------------
alter table app_config         enable row level security;
alter table fan                enable row level security;
alter table source_ticketing   enable row level security;
alter table source_membership  enable row level security;
alter table source_merchandise enable row level security;
alter table source_experiences enable row level security;
alter table fan_source_link    enable row level security;
alter table identity_review    enable row level security;
alter table segment            enable row level security;
alter table journey_enrolment  enable row level security;

-- ---------------------------------------------------------------------
-- 8. PERMISSIONS: only the server-side role may use these tables.
--    (Row level security above blocks the public key; this lets the
--    server key through. Tables created with SQL do not get this
--    automatically.)
-- ---------------------------------------------------------------------
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
