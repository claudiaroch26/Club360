import { getDataQuality } from "@/lib/data";
import { num, pct } from "@/lib/format";
import { Card, PageTitle, TableWrap, td, th } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Data Quality" };

const WHY: Record<string, { why: string; sql: string; unit: string }> = {
  usable_email: {
    unit: "contacts",
    why: "Caps every email audience you will ever build.",
    sql: "select count(*) from v_fan_profile where has_usable_email;   -- email is valid after normalisation",
  },
  marketing_consent: {
    unit: "contacts",
    why: "Caps it again. Legally, this is the real ceiling.",
    sql: "select count(*) from v_fan_profile where email_consent or sms_consent;",
  },
  duplicates_merged: {
    unit: "possible duplicates",
    why: "What the CRM found on day one. Merging only happens after a human approves, so merged starts at zero.",
    sql: "select count(*) from fan where merged_into is not null;   -- of: identity_review rows with a candidate",
  },
  unresolved_records: {
    unit: "source records",
    why: "What the matcher could not place with confidence: records with only a name, or only a name and city.",
    sql: "select count(distinct (source_name, source_record_id)) from identity_review\nwhere status = 'pending' and match_reason in ('name_only','name_city','bridge');",
  },
  no_interaction_24m: {
    unit: "contacts",
    why: "Your stale base: people with no purchase or match in two years.",
    sql: "select count(*) from v_fan_profile\nwhere last_activity is null or last_activity < as_of_date - interval '24 months';",
  },
  unreachable: {
    unit: "contacts",
    why: "People you pay to store and cannot contact: no consented, usable email or phone.",
    sql: "select count(*) from v_fan_profile where not reachable_by_email and not reachable_by_sms;",
  },
};

const RULES: Array<[string, string, string, string]> = [
  ["1", "Same normalised email as an existing person", "Match automatically", "1.00"],
  ["2b", "Experience whose ticket ID is a known ticket", "Match automatically", "0.95"],
  ["2", "No email, phone matches exactly one person", "Match automatically", "0.90"],
  ["3", "Same phone but a different email", "Match, flag for review", "0.70"],
  ["4", "Same name and city, nothing else shared", "New person, send to manual review", "0.50"],
  ["5", "Nothing matches", "Create a new CRM person", "1.00"],
];

const METHOD_NAME: Record<string, string> = {
  email_exact: "Rule 1 · same email",
  ticket_id: "Rule 2b · ticket ID",
  phone_exact: "Rule 2 · same phone",
  phone_diff_email: "Rule 3 · same phone, different email (flagged)",
  new_person: "Rule 4/5 · new person",
};

export default async function DataQualityPage() {
  const { metrics, identity } = await getDataQuality();
  const links = identity.filter((i) => i.kind === "link_method");
  const reviews = identity.filter((i) => i.kind === "review_reason");
  const totalLinks = links.reduce((s, l) => s + l.n, 0);

  return (
    <>
      <PageTitle title="Data Quality" subtitle="Six numbers, each calculated live from the database, each shown with its denominator." />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {metrics.map((m) => {
          const info = WHY[m.metric];
          return (
            <Card key={m.metric}>
              <p className="text-xs font-bold uppercase tracking-wider text-steel">{m.label}</p>
              <p className="mt-2 text-4xl font-black tracking-tight text-tiger">{num(m.numerator)}</p>
              <p className="text-sm text-white/80">
                of {num(m.denominator)} {info.unit} · <span className="font-bold">{pct(m.numerator, m.denominator)}</span>
              </p>
              <div className="mt-3 h-2 rounded bg-white/10">
                <div className="h-2 rounded bg-tiger" style={{ width: `${m.denominator ? Math.min(100, (100 * m.numerator) / m.denominator) : 0}%` }} />
              </div>
              <p className="mt-3 text-xs text-white/70">{info.why}</p>
              <details className="mt-2 text-xs text-steel">
                <summary className="cursor-pointer hover:text-white">The SQL behind it</summary>
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded bg-black/40 p-2 text-white/80">{info.sql}</pre>
                <p className="mt-1">Full version: supabase/views.sql → v_data_quality</p>
              </details>
            </Card>
          );
        })}
      </div>

      <h2 className="mb-3 mt-10 text-2xl font-black tracking-tight">Identity resolution</h2>
      <p className="mb-4 max-w-3xl text-sm text-white/80">
        Fans arrive from four systems, each with its own idea of who someone is. CLUB360 mints its own ID for every
        person (never an email or phone) and applies these rules in order. The first rule that matches wins. Original
        records are never changed or deleted: every one gets a link recording how it was matched.
      </p>

      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>Priority</th>
              <th className={th}>Matching rule</th>
              <th className={th}>Action</th>
              <th className={`${th} text-right`}>Confidence</th>
            </tr>
          </thead>
          <tbody>
            {RULES.map(([p, rule, action, conf]) => (
              <tr key={p}>
                <td className={`${td} font-black text-tiger`}>{p}</td>
                <td className={td}>{rule}</td>
                <td className={td}>{action}</td>
                <td className={`${td} text-right`}>{conf}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>

      <ul className="mt-4 max-w-3xl list-disc space-y-1 pl-5 text-sm text-white/80">
        <li>A similar name alone <span className="font-bold text-tiger">never</span> merges two people.</li>
        <li>Emails and phones are cleaned for comparing only. Anything unreadable is treated as missing, never guessed.</li>
        <li>A phone shared by several people is never matched automatically.</li>
        <li>Running the matcher again changes nothing: a record that already has a link is skipped.</li>
        <li>When two profiles are merged, the older ID survives and the other keeps a pointer to it (<code>merged_into</code>).</li>
      </ul>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <Card title={`How ${num(totalLinks)} source records were matched`}>
          {links.map((l) => (
            <div key={l.key} className="mb-2 flex justify-between text-sm last:mb-0">
              <span>{METHOD_NAME[l.key] ?? l.key}</span>
              <span className="font-semibold">{num(l.n)}</span>
            </div>
          ))}
        </Card>
        <Card title="Decisions waiting for a human">
          {reviews.map((r) => (
            <div key={r.key} className="mb-2 flex justify-between text-sm last:mb-0">
              <span>{r.key}</span>
              <span className="font-semibold">{num(r.n)}</span>
            </div>
          ))}
          {reviews.length === 0 && <p className="text-sm text-steel">Nothing to review.</p>}
        </Card>
      </div>

      <Card title="What the matcher deliberately cannot do" className="mt-4">
        <p className="text-sm text-white/80">
          A record with no email, no phone and no ticket ID (a till receipt without a loyalty card, or a booking with
          only a name) cannot be linked safely, so it becomes its own profile and is counted as unresolved. The business
          cost is real: that person&apos;s purchases are invisible to every segment. The fix is at the till: ask for an
          email or loyalty card, and offer something in exchange.
        </p>
      </Card>
    </>
  );
}
