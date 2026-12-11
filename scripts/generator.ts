/**
 * CLUB360 synthetic data generator.
 *
 * Produces FICTIONAL fans and four messy source systems, plus a ground-truth
 * answer key, so the identity matcher, consent rules, lifecycle stages and
 * segments can be tested against a known answer.
 *
 * - Deterministic: same seed => same data every time.
 * - Emails use reserved example.com/.org/.net domains (nobody can own them).
 * - Phones are randomly generated; names are random combinations.
 */
import { normaliseEmail, normalisePhone } from "../src/lib/normalise";

export const AS_OF = "2026-12-11";
export const SEED = 360;

// ---------------------------------------------------------------- types
type Cell = string | number | boolean | null;
export type Row = Record<string, Cell>; // keys starting with "_" are hidden helpers
type SourceName = "ticketing" | "membership" | "merchandise" | "experiences";

interface Person {
  gt: string; // ground-truth person id (never used by the CRM)
  first: string;
  last: string;
  city: string;
  email: string;
  email2: string;
  phone: string; // 9 digits
  emailConsent: boolean;
  smsConsent: boolean;
  archetype: string;
}

export interface GroundTruth {
  as_of_date: string;
  seed: number;
  people: Array<Record<string, string | number | boolean | null>>;
  records: Array<{ source: SourceName; record_id: string; person: string }>;
  traps: Record<string, unknown>;
}

export interface DefectEntry {
  type: string;
  source: SourceName | "person";
  record_id: string;
}

export interface Generated {
  ticketing: Row[];
  membership: Row[];
  merchandise: Row[];
  experiences: Row[];
  groundTruth: GroundTruth;
  defects: DefectEntry[];
  defectSummary: Record<string, number>;
}

// ---------------------------------------------------------------- dates
const DAY = 86_400_000;
const toMs = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => toIso(toMs(iso) + n * DAY);
const toEs = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export function monthsBefore(iso: string, months: number): string {
  const d = new Date(toMs(iso));
  d.setUTCMonth(d.getUTCMonth() - months);
  return toIso(d.getTime());
}
export const M6 = monthsBefore(AS_OF, 6); // 2026-06-11
export const M9 = monthsBefore(AS_OF, 9); // 2026-03-11
export const M12 = monthsBefore(AS_OF, 12); // 2025-12-11
export const M24 = monthsBefore(AS_OF, 24); // 2024-12-11

// ---------------------------------------------------------------- names
const FIRST = [
  "María", "Carmen", "Lucía", "Paula", "Laura", "Marta", "Elena", "Sara", "Ana", "Irene",
  "Claudia", "Alba", "Noelia", "Raquel", "Beatriz", "Cristina", "Pilar", "Rocío", "Silvia", "Teresa",
  "Javier", "Carlos", "Miguel", "David", "Pablo", "Sergio", "Alejandro", "Daniel", "Adrián", "Rubén",
  "Álvaro", "Hugo", "Iván", "Diego", "Marcos", "Óscar", "Raúl", "Jorge", "Andrés", "Víctor",
];
const LAST = [
  "García", "Rodríguez", "González", "Fernández", "López", "Martínez", "Sánchez", "Pérez", "Gómez", "Martín",
  "Jiménez", "Ruiz", "Hernández", "Díaz", "Moreno", "Muñoz", "Álvarez", "Romero", "Alonso", "Gutiérrez",
  "Navarro", "Torres", "Domínguez", "Vázquez", "Ramos", "Gil", "Ramírez", "Serrano", "Blanco", "Molina",
  "Morales", "Suárez", "Ortega", "Delgado", "Castro", "Ortiz", "Rubio", "Marín", "Sanz", "Iglesias",
  "Núñez", "Medina", "Garrido", "Cortés", "Castillo", "Santos", "Lozano", "Guerrero", "Cano", "Prieto",
];
const CITIES = [
  "Madrid", "Madrid", "Madrid", "Madrid", "Madrid", "Madrid", "Madrid",
  "Alcalá de Henares", "Getafe", "Alcorcón", "Móstoles", "Leganés", "Fuenlabrada", "Barcelona", "Valencia",
];
const OPPONENTS = [
  "Bilbao Wolves", "Sevilla Falcons", "Valencia Bulls", "Málaga Sharks", "Zaragoza Lynx",
  "Vigo Herons", "Granada Foxes", "Gijón Bears", "Murcia Hawks", "Cádiz Dolphins",
];
const PRODUCTS: Array<[string, number]> = [
  ["Home shirt 26/27", 89], ["Away shirt 26/27", 85], ["Scarf", 18], ["Cap", 22],
  ["Training jacket", 65], ["Mug", 9], ["Kids shirt", 49], ["Backpack", 35], ["Keyring", 6],
];

const slug = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z]/g, "");

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- matches
interface Match {
  date: string;
  name: string;
}
function buildMatches(): Match[] {
  const out: Match[] = [];
  let d = "2024-08-25";
  let i = 0;
  while (d <= "2027-01-31") {
    const month = +d.slice(5, 7);
    if (month !== 6 && month !== 7) {
      out.push({ date: d, name: `Madrid Tigers vs ${OPPONENTS[i % OPPONENTS.length]}` });
      i++;
    }
    d = addDays(d, 14);
  }
  return out;
}

// ================================================================ MAIN
export function generate(seed: number = SEED): Generated {
  const rng = mulberry32(seed);
  const rand = (n: number) => Math.floor(rng() * n);
  const between = (a: number, b: number) => a + rand(b - a + 1);
  const chance = (p: number) => rng() < p;
  const pick = <T>(arr: T[]): T => arr[rand(arr.length)];
  const sample = <T>(arr: T[], n: number): T[] => {
    const copy = [...arr];
    const out: T[] = [];
    while (out.length < n && copy.length) out.push(copy.splice(rand(copy.length), 1)[0]);
    return out;
  };

  const matches = buildMatches();
  const played = matches.filter((m) => m.date < AS_OF);
  const matchesIn = (from: string, to: string) =>
    played.filter((m) => m.date >= from && m.date <= to);

  const defects: DefectEntry[] = [];
  const logDefect = (type: string, source: SourceName | "person", record_id: string) =>
    defects.push({ type, source, record_id });

  // ------------------------------------------------ people
  const people: Person[] = [];
  const usedNames = new Set<string>();
  const usedPhones = new Set<string>();
  let personCounter = 0;

  function newPerson(archetype: string, copyNameFrom?: Person): Person {
    personCounter++;
    let first: string, last: string, city: string;
    if (copyNameFrom) {
      ({ first, last, city } = copyNameFrom);
    } else {
      do {
        first = pick(FIRST);
        last = pick(LAST);
        city = pick(CITIES);
      } while (usedNames.has(`${first}|${last}|${city}`));
      usedNames.add(`${first}|${last}|${city}`);
    }
    let phone: string;
    do {
      phone = "6" + String(between(0, 99999999)).padStart(8, "0");
    } while (usedPhones.has(phone));
    usedPhones.add(phone);
    const n = personCounter;
    const p: Person = {
      gt: `P${String(n).padStart(4, "0")}`,
      first,
      last,
      city,
      email: `${slug(first)}.${slug(last)}${n}@${pick(["example.com", "example.org", "example.net"])}`,
      email2: `${slug(first)[0]}${slug(last)}${n}@${pick(["example.net", "example.org"])}`,
      phone,
      emailConsent: chance(0.72),
      smsConsent: chance(0.5),
      archetype,
    };
    people.push(p);
    return p;
  }

  // ------------------------------------------------ record stores
  const ticketing: Row[] = [];
  const membership: Row[] = [];
  const merchandise: Row[] = [];
  const experiences: Row[] = [];
  const gtRecords: GroundTruth["records"] = [];
  const consentSeen = new Map<string, { email: boolean[]; sms: boolean[] }>();
  let nTicket = 0, nMember = 0, nMerch = 0, nBooking = 0;

  const PHONE_FORMATS: Array<(d: string) => string> = [
    (d) => d,
    (d) => `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7)}`,
    (d) => `+34 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`,
    (d) => `0034${d}`,
    (d) => `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`,
    (d) => `+34${d}`,
  ];

  interface Opts {
    email?: string | null;
    phone?: string | null; // 9 digits
    city?: string | null;
    first?: string;
    last?: string;
    emailConsent?: boolean | null;
    smsConsent?: boolean | null;
  }

  interface Ident {
    first: string;
    last: string;
    city: string | null;
    email: string | null;
    phone: string | null;
    emailConsent: boolean | null;
    smsConsent: boolean | null;
  }

  /** Build the identity cells for one source record, applying planted defects. */
  function ident(
    p: Person,
    source: SourceName,
    id: string,
    o: Opts,
    cfg: { phoneProb: number; cityProb: number; hasEmail: boolean; hasConsent: boolean },
  ): Ident {
    // phone
    let phoneDigits: string | null =
      o.phone !== undefined ? o.phone : chance(cfg.phoneProb) ? p.phone : null;
    // email
    let emailRaw: string | null = cfg.hasEmail ? (o.email !== undefined ? o.email : p.email) : null;
    if (cfg.hasEmail && o.email === undefined && emailRaw && phoneDigits && chance(0.05)) {
      emailRaw = null;
      logDefect("missing_email", source, id);
    }
    if (cfg.hasEmail && !emailRaw && !phoneDigits && o.email === undefined && o.phone === undefined) {
      phoneDigits = p.phone; // never leave a default record with no identifier at all
    }
    // email formatting defects
    if (emailRaw && o.email === undefined && chance(0.12)) {
      const v = rand(3);
      emailRaw = v === 0 ? emailRaw.toUpperCase() : v === 1 ? ` ${emailRaw} ` : emailRaw.replace(/^./, (c) => c.toUpperCase());
      logDefect("email_case_or_spaces", source, id);
    }
    // phone formatting defects
    let phoneCell: string | null = null;
    if (phoneDigits) {
      const fmt = rand(PHONE_FORMATS.length);
      phoneCell = PHONE_FORMATS[fmt](phoneDigits);
      if (fmt !== 0) logDefect("phone_format_variant", source, id);
    }
    // name variants
    let first = o.first ?? p.first;
    let last = o.last ?? p.last;
    if (o.first === undefined && chance(0.1)) {
      const v = rand(3);
      if (v === 0) { first = first.toUpperCase(); last = last.toUpperCase(); }
      else if (v === 1) { first = first.normalize("NFD").replace(/\p{M}/gu, ""); last = last.normalize("NFD").replace(/\p{M}/gu, ""); }
      else { first = ` ${first} `; last = last.toLowerCase(); }
      logDefect("name_variant", source, id);
    }
    // city
    const city = o.city !== undefined ? o.city : chance(cfg.cityProb) ? p.city : null;
    // consent
    let emailConsent: boolean | null = null;
    let smsConsent: boolean | null = null;
    if (cfg.hasConsent) {
      emailConsent = o.emailConsent !== undefined ? o.emailConsent : chance(0.08) ? null : p.emailConsent;
      smsConsent = o.smsConsent !== undefined ? o.smsConsent : chance(0.08) ? null : p.smsConsent;
      if (emailConsent === null) logDefect("consent_unknown", source, id);
      const seen = consentSeen.get(p.gt) ?? { email: [], sms: [] };
      if (emailConsent !== null) seen.email.push(emailConsent);
      if (smsConsent !== null) seen.sms.push(smsConsent);
      consentSeen.set(p.gt, seen);
    }
    return { first, last, city, email: emailRaw, phone: phoneCell, emailConsent, smsConsent };
  }

  const money = (a: number, b: number) => Math.round((a + rng() * (b - a)) * 100) / 100;

  // ---- emitters
  function addTicket(
    p: Person,
    m: Match,
    s: { status?: string; attendance?: string; type?: string; purchase?: string } = {},
    o: Opts = {},
  ): string {
    const id = `TK-${String(++nTicket).padStart(6, "0")}`;
    const type = s.type ?? (chance(0.1) ? "season" : "single");
    const status = s.status ?? "completed";
    const attendance =
      s.attendance ?? (m.date >= AS_OF ? "upcoming" : chance(0.85) ? "attended" : "no_show");
    const purchase = s.purchase ?? addDays(m.date, -between(2, 14));
    const i = ident(p, "ticketing", id, o, { phoneProb: 0.9, cityProb: 0.85, hasEmail: true, hasConsent: true });
    ticketing.push({
      ticket_id: id,
      first_name: i.first,
      last_name: i.last,
      city: i.city,
      email: i.email,
      phone: i.phone,
      email_consent: i.emailConsent,
      sms_consent: i.smsConsent,
      purchase_date: purchase,
      match_name: m.name,
      match_date: m.date,
      ticket_type: type,
      amount: type === "season" ? money(14, 22) : money(22, 75),
      status,
      attendance_status: status === "completed" ? attendance : null,
      _gt: p.gt,
    });
    gtRecords.push({ source: "ticketing", record_id: id, person: p.gt });
    return id;
  }

  function addMembership(
    p: Person,
    s: { start: string; status: string; type?: string },
    o: Opts = {},
  ): string {
    const id = `MB-${String(++nMember).padStart(6, "0")}`;
    const type = s.type ?? pick(["Basic", "Basic", "Premium", "VIP"]);
    const i = ident(p, "membership", id, o, { phoneProb: 0.85, cityProb: 1, hasEmail: true, hasConsent: true });
    membership.push({
      membership_id: id,
      first_name: i.first,
      last_name: i.last,
      city: i.city,
      email: i.email,
      phone: i.phone,
      email_consent: i.emailConsent,
      sms_consent: i.smsConsent,
      membership_type: type,
      start_date: s.start,
      renewal_date: addDays(s.start, 365),
      status: s.status,
      amount: type === "Basic" ? 60 : type === "Premium" ? 150 : 400,
      _gt: p.gt,
    });
    gtRecords.push({ source: "membership", record_id: id, person: p.gt });
    return id;
  }

  function addMerch(
    p: Person,
    s: { date: string; channel: "online" | "store"; status?: string },
    o: Opts = {},
  ): string {
    const id = `TX-${String(++nMerch).padStart(6, "0")}`;
    const [product, price] = pick(PRODUCTS);
    const online = s.channel === "online";
    const i = ident(p, "merchandise", id, o, {
      phoneProb: online ? 0.4 : 0,
      cityProb: online ? 0.6 : 0,
      hasEmail: online,
      hasConsent: online,
    });
    merchandise.push({
      transaction_id: id,
      first_name: i.first,
      last_name: i.last,
      city: i.city,
      email: i.email,
      phone: i.phone,
      email_consent: i.emailConsent,
      sms_consent: i.smsConsent,
      purchase_date: toEs(s.date), // this source uses dd/mm/yyyy
      product,
      amount: price,
      channel: s.channel,
      status: s.status ?? "completed",
      _gt: p.gt,
      _date: s.date,
    });
    logDefect("date_format_dd_mm_yyyy", "merchandise", id);
    gtRecords.push({ source: "merchandise", record_id: id, person: p.gt });
    return id;
  }

  function addExperience(
    p: Person,
    s: { date: string; ticketId?: string | null; withPhone: boolean },
    o: Opts = {},
  ): string {
    const id = `BK-${String(++nBooking).padStart(6, "0")}`;
    const type = pick(["Stadium Tour", "Stadium Tour", "Museum Visit", "VIP Experience"]);
    const i = ident(p, "experiences", id, { ...o, phone: s.withPhone ? undefined : null, email: null }, {
      phoneProb: 1,
      cityProb: 0.3,
      hasEmail: false,
      hasConsent: false,
    });
    experiences.push({
      booking_id: id,
      ticket_id: s.ticketId ?? null,
      first_name: i.first,
      last_name: i.last,
      city: i.city,
      phone: i.phone,
      booking_date: toEs(s.date), // dd/mm/yyyy
      experience_type: type,
      amount: type === "VIP Experience" ? money(120, 220) : type === "Stadium Tour" ? 18 : 12,
      _gt: p.gt,
      _date: s.date,
    });
    logDefect("date_format_dd_mm_yyyy", "experiences", id);
    gtRecords.push({ source: "experiences", record_id: id, person: p.gt });
    return id;
  }

  // helpers for scenarios
  const attendMatches = (p: Person, ms: Match[], o: Opts = {}) =>
    ms.forEach((m) => addTicket(p, m, { attendance: "attended" }, o));
  const randomDate = (from: string, to: string) =>
    addDays(from, rand(Math.max(1, Math.round((toMs(to) - toMs(from)) / DAY))));
  const recent6 = matchesIn(M6, addDays(AS_OF, -1));
  const season2526 = matchesIn("2025-08-01", "2026-05-31");

  // ================================================== ARCHETYPES
  // 1. Engaged, no merchandise in the last 12 months  (Segment 2 targets)
  for (let k = 0; k < 45; k++) {
    const p = newPerson("engaged_no_merch");
    attendMatches(p, sample(recent6, between(3, 6)));
    if (chance(0.3)) attendMatches(p, sample(season2526.filter((m) => m.date < M6), between(1, 3)));
    if (chance(0.4)) addMerch(p, { date: randomDate("2025-01-10", "2025-11-30"), channel: "online" });
  }
  // 2. Engaged AND bought merchandise recently  (must NOT be in Segment 2)
  for (let k = 0; k < 40; k++) {
    const p = newPerson("engaged_with_merch");
    attendMatches(p, sample(recent6, between(3, 6)));
    for (let j = 0; j < between(1, 3); j++)
      addMerch(p, { date: randomDate(addDays(M12, 1), "2026-12-05"), channel: pick(["online", "online", "store"]) });
  }
  // 3. Near miss: only 2 attended in last 6 months  (must NOT be in Segment 2)
  for (let k = 0; k < 15; k++) {
    const p = newPerson("near_miss_engaged");
    attendMatches(p, sample(recent6, 2));
    addTicket(p, pick(recent6.filter((m) => m.date >= M6)), { attendance: "no_show" });
  }
  // 4. Lapsed ticket buyers: last attendance before 9 months ago  (Segment 1 targets)
  for (let k = 0; k < 60; k++) {
    const p = newPerson("lapsed_ticket");
    attendMatches(p, sample(matchesIn("2024-08-01", "2026-03-10"), between(1, 6)));
    if (chance(0.3)) addMerch(p, { date: randomDate("2024-10-01", "2026-02-28"), channel: "online" });
  }
  // 5. Almost lapsed: last attendance within 9 months  (must NOT be in Segment 1)
  for (let k = 0; k < 10; k++) {
    const p = newPerson("almost_lapsed");
    attendMatches(p, sample(matchesIn("2026-03-12", "2026-05-31"), between(1, 3)));
    if (chance(0.5)) attendMatches(p, sample(matchesIn("2024-08-01", "2025-12-31"), between(1, 3)));
  }
  // 6. Active members
  for (let k = 0; k < 55; k++) {
    const p = newPerson("active_member");
    const start = randomDate(addDays(M12, 1), "2026-11-30");
    if (chance(0.2)) addMembership(p, { start: addDays(start, -365), status: "expired" });
    addMembership(p, { start, status: "active" });
    if (chance(0.55)) attendMatches(p, sample(matchesIn(addDays(M12, 1), addDays(AS_OF, -1)), between(1, 4)));
    if (chance(0.4)) addMerch(p, { date: randomDate("2025-06-01", "2026-12-05"), channel: "online" });
  }
  // 7. Expired members (not members any more)
  for (let k = 0; k < 15; k++) {
    const p = newPerson("expired_member");
    addMembership(p, { start: randomDate("2024-09-01", "2025-06-30"), status: "expired" });
    if (chance(0.5)) attendMatches(p, sample(matchesIn("2024-08-01", "2025-06-30"), between(1, 3)));
  }
  // 8. Merchandise only (online with email / store without email)
  for (let k = 0; k < 70; k++) {
    const p = newPerson("merch_only");
    const online = k < 40;
    const n = between(1, 4);
    for (let j = 0; j < n; j++)
      addMerch(
        p,
        { date: randomDate("2024-09-01", "2026-12-05"), channel: online ? "online" : "store" },
        online
          ? {}
          : k < 58
            ? { phone: p.phone } // store loyalty card with phone only
            : {}, // store, no identifier at all (name only)
      );
  }
  // 9. Experience only (phone, or name only)
  for (let k = 0; k < 40; k++) {
    const p = newPerson("experience_only");
    const withPhone = k < 30;
    for (let j = 0; j < between(1, 2); j++)
      addExperience(p, { date: randomDate("2025-01-01", "2026-12-05"), withPhone, ticketId: null });
  }
  // 10. Ticket + experience linked by ticket ID only  (Rule 2b)
  for (let k = 0; k < 25; k++) {
    const p = newPerson("ticket_plus_experience");
    const m = pick(matchesIn("2025-08-01", addDays(AS_OF, -1)));
    const tid = addTicket(p, m, { attendance: "attended" });
    addExperience(p, { date: addDays(m.date, 0), ticketId: tid, withPhone: k >= 15 });
  }
  // 11. First-time ticket buyers  (journey)
  for (let k = 0; k < 25; k++) {
    const p = newPerson("first_time_buyer");
    if (k >= 20) p.emailConsent = false; // excluded: no consent
    const upcoming = matches.filter((m) => m.date >= AS_OF && m.date <= addDays(AS_OF, 30));
    const m = pick(upcoming);
    addTicket(p, m, { type: "single", purchase: randomDate(addDays(AS_OF, -28), addDays(AS_OF, -1)) });
    if (k >= 15 && k < 20) addMembership(p, { start: addDays(AS_OF, -20), status: "active" }); // excluded: member
  }
  // 12. Prospects: only cancelled tickets
  for (let k = 0; k < 20; k++) {
    const p = newPerson("prospect");
    for (let j = 0; j < between(1, 2); j++)
      addTicket(p, pick(matchesIn("2025-09-01", addDays(AS_OF, -1))), { status: pick(["cancelled", "refunded"]) });
  }
  // 13. Casual repeat buyers
  for (let k = 0; k < 50; k++) {
    const p = newPerson("repeat_casual");
    attendMatches(p, sample(matchesIn("2025-01-01", addDays(AS_OF, -1)), between(2, 4)));
  }
  // 14. Stale: only old activity (> 24 months ago)
  for (let k = 0; k < 30; k++) {
    const p = newPerson("stale");
    attendMatches(p, sample(matchesIn("2024-08-01", "2024-12-05"), between(1, 3)));
  }
  // 15. Ticket + merchandise store row matched by PHONE only  (Rule 2)
  for (let k = 0; k < 20; k++) {
    const p = newPerson("ticket_store_phone");
    attendMatches(p, sample(matchesIn(addDays(M12, 1), addDays(AS_OF, -1)), between(1, 3)));
    addMerch(p, { date: randomDate(addDays(M12, 1), "2026-12-05"), channel: "store" }, { phone: p.phone });
  }

  // ================================================== TRAPS
  const traps = {
    two_email_same_phone: [] as string[],
    bridge: [] as string[],
    same_person_split: [] as string[],
    homonym_pairs: [] as string[][],
    consent_conflict: [] as string[],
    invalid_email_records: [] as string[],
  };

  // T1. Same person, two emails, same phone  (Rule 3: match with review flag)
  for (let k = 0; k < 12; k++) {
    const p = newPerson("two_email_same_phone");
    traps.two_email_same_phone.push(p.gt);
    attendMatches(p, sample(matchesIn(addDays(M12, 1), addDays(AS_OF, -1)), 2));
    addMerch(p, { date: randomDate(addDays(M12, 1), "2026-12-05"), channel: "online" }, { email: p.email2, phone: p.phone, city: p.city });
  }
  // T2. Bridge: ticketing(email1, phone1) / membership(email2, phone2) / merch(email1, phone2)
  for (let k = 0; k < 5; k++) {
    const p = newPerson("bridge");
    traps.bridge.push(p.gt);
    const phone2 = String(between(600000000, 699999999));
    usedPhones.add(phone2);
    addTicket(p, pick(matchesIn(addDays(M12, 1), addDays(AS_OF, -1))), { attendance: "attended" }, { email: p.email, phone: p.phone });
    addMembership(p, { start: randomDate(addDays(M12, 1), "2026-06-30"), status: "active" }, { email: p.email2, phone: phone2 });
    addMerch(p, { date: randomDate(addDays(M12, 1), "2026-12-05"), channel: "online" }, { email: p.email, phone: phone2 });
  }
  // T3. Same person under two different identities, same name + city, nothing else shared  (Rule 4: review)
  for (let k = 0; k < 8; k++) {
    const p = newPerson("same_person_split");
    traps.same_person_split.push(p.gt);
    attendMatches(p, sample(matchesIn(addDays(M12, 1), addDays(AS_OF, -1)), 2), { email: p.email, phone: p.phone, city: p.city }); // identity 1
    addMerch(
      p,
      { date: randomDate(addDays(M12, 1), "2026-12-05"), channel: "online" },
      { email: p.email2, phone: String(between(600000000, 699999999)), city: p.city, first: p.first, last: p.last },
    );
  }
  // T4. Two DIFFERENT people with the same name and city  (must never auto-merge)
  for (let k = 0; k < 6; k++) {
    const a = newPerson("homonym_a");
    const b = newPerson("homonym_b", a);
    traps.homonym_pairs.push([a.gt, b.gt]);
    addTicket(a, pick(matchesIn(addDays(M12, 1), addDays(AS_OF, -1))), { attendance: "attended" }, { city: a.city, first: a.first, last: a.last });
    addMerch(b, { date: randomDate(addDays(M12, 1), "2026-12-05"), channel: "online" }, { city: b.city, first: b.first, last: b.last });
  }
  // T5. Consent conflict: one source says yes, another says no  (any opt-out wins)
  for (let k = 0; k < 15; k++) {
    const p = newPerson("consent_conflict");
    p.emailConsent = true;
    traps.consent_conflict.push(p.gt);
    attendMatches(p, sample(matchesIn(addDays(M12, 1), addDays(AS_OF, -1)), 2), { email: p.email, phone: p.phone, emailConsent: true });
    addMerch(p, { date: randomDate(addDays(M12, 1), "2026-12-05"), channel: "online" }, { email: p.email, phone: null, emailConsent: false });
    logDefect("consent_conflict", "person", p.gt);
  }
  // T6. Invalid emails in merchandise  (normalise to null, never guessed)
  const broken = ["ana@@example.com", "maria.lopez example.com", "carlos@example", "no-email", "@example.org", "pablo..@", "lucia@example,com", "n/a", "sergio.example.com", "hugo@@@"];
  const merchOnlineRows = merchandise.filter((r) => r.channel === "online" && r.email && String(r.email).trim() !== "");
  const eligible = merchOnlineRows.filter((r) => {
    const gt = String(r._gt);
    return people.find((q) => q.gt === gt)?.archetype === "merch_only";
  });
  for (let k = 0; k < broken.length && k < eligible.length; k++) {
    const row = eligible[k];
    row.email = broken[k];
    traps.invalid_email_records.push(String(row.transaction_id));
    logDefect("invalid_email", "merchandise", String(row.transaction_id));
  }

  // ================================================== GROUND-TRUTH PEOPLE
  // Expected values, computed independently from the generated records.
  const byPerson = <T extends Row>(rows: T[]) => {
    const m = new Map<string, T[]>();
    rows.forEach((r) => m.set(String(r._gt), [...(m.get(String(r._gt)) ?? []), r]));
    return m;
  };
  const tBy = byPerson(ticketing);
  const mBy = byPerson(membership);
  const gBy = byPerson(merchandise);
  const eBy = byPerson(experiences);

  const gtPeople: GroundTruth["people"] = people.map((p) => {
    const t = tBy.get(p.gt) ?? [];
    const mb = mBy.get(p.gt) ?? [];
    const g = gBy.get(p.gt) ?? [];
    const e = eBy.get(p.gt) ?? [];

    const tDone = t.filter((r) => r.status === "completed");
    const gDone = g.filter((r) => r.status === "completed");
    const mbDone = mb.filter((r) => r.status !== "cancelled");
    const txCount = tDone.length + gDone.length + mbDone.length + e.length;

    const dates: string[] = [
      ...tDone.map((r) => String(r.purchase_date)),
      ...tDone.filter((r) => r.attendance_status === "attended").map((r) => String(r.match_date)),
      ...gDone.map((r) => String(r._date)),
      ...mbDone.map((r) => String(r.start_date)),
      ...e.map((r) => String(r._date)),
    ];
    const lastActivity = dates.length ? dates.sort().at(-1)! : null;
    const isMember = mb.some((r) => r.status === "active" && String(r.renewal_date) >= AS_OF);

    let lifecycle = "prospect";
    if (isMember) lifecycle = "member";
    else if (txCount >= 1 && lastActivity !== null && lastActivity < M12) lifecycle = "lapsed";
    else if (txCount >= 2) lifecycle = "repeat_customer";
    else if (txCount === 1) lifecycle = "customer";

    // consent: any opt-out wins; unknown never counts as yes
    const seen = consentSeen.get(p.gt) ?? { email: [], sms: [] };
    const emailConsent = seen.email.length > 0 && seen.email.every(Boolean);
    const smsConsent = seen.sms.length > 0 && seen.sms.every(Boolean);

    // usable email: at least one record carries an email that normalises
    const allEmails = [...t, ...mb, ...g].map((r) => normaliseEmail(r.email as string | null));
    const hasUsableEmail = allEmails.some((x) => x !== null);
    const allPhones = [...t, ...mb, ...g, ...e].map((r) => normalisePhone(r.phone as string | null));
    const hasUsablePhone = allPhones.some((x) => x !== null);

    // Segment 1: Lapsed Ticket Buyers
    const playedTickets = tDone.filter((r) => String(r.match_date) < AS_OF);
    const attendedRecently = tDone.some((r) => r.attendance_status === "attended" && String(r.match_date) >= M9 && String(r.match_date) < AS_OF);
    const seg1 = playedTickets.length >= 1 && !attendedRecently && emailConsent && hasUsableEmail;
    // Segment 2: Engaged, no merch
    const attended6 = tDone.filter((r) => r.attendance_status === "attended" && String(r.match_date) >= M6 && String(r.match_date) < AS_OF).length;
    const merch12 = gDone.some((r) => String(r._date) >= M12);
    const seg2 = attended6 >= 3 && !merch12 && emailConsent && hasUsableEmail;

    return {
      gt: p.gt,
      archetype: p.archetype,
      first_name: p.first,
      last_name: p.last,
      city: p.city,
      expected_lifecycle: lifecycle,
      expected_transactions: txCount,
      expected_ticket_purchases: tDone.length,
      expected_merch_purchases: gDone.length,
      expected_experiences: e.length,
      expected_last_activity: lastActivity,
      expected_email_consent: emailConsent,
      expected_sms_consent: smsConsent,
      has_usable_email: hasUsableEmail,
      has_usable_phone: hasUsablePhone,
      in_segment_lapsed_ticket_buyers: seg1,
      in_segment_engaged_no_merch: seg2,
    };
  });

  const defectSummary: Record<string, number> = {};
  defects.forEach((d) => (defectSummary[d.type] = (defectSummary[d.type] ?? 0) + 1));

  return {
    ticketing,
    membership,
    merchandise,
    experiences,
    groundTruth: { as_of_date: AS_OF, seed, people: gtPeople, records: gtRecords, traps },
    defects,
    defectSummary,
  };
}
