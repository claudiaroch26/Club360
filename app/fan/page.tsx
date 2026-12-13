import Link from "next/link";
import { notFound } from "next/navigation";
import { getFanPage } from "@/lib/data";
import { eur, fmtDate, fullName, num, SOURCE_LABEL, TYPE_LABEL } from "@/lib/format";
import { Card, Pill, StageBadge, TableWrap, td, th } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fan profile" };

const METHOD_LABEL: Record<string, string> = {
  email_exact: "Rule 1 · same email",
  ticket_id: "Rule 2b · ticket ID",
  phone_exact: "Rule 2 · same phone",
  phone_diff_email: "Rule 3 · same phone, different email (flagged)",
  new_person: "Rule 4/5 · new person (nothing safe to match)",
  manual_merge: "Manual merge",
};
const REASON_LABEL: Record<string, string> = {
  phone_diff_email: "Same phone, different email: please confirm",
  name_city: "Same name and city only: not merged",
  bridge: "Connects two profiles: please review",
  name_only: "Nothing to identify this record by",
};

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="mb-2 flex justify-between gap-4 text-sm last:mb-0">
    <span className="text-steel">{label}</span>
    <span className="text-right font-medium">{children}</span>
  </div>
);

const str = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));

export default async function FanPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id = "" } = await searchParams;
  if (!id) notFound();
  const page = await getFanPage(id);
  if (page.status === "not_found") notFound();
  if (page.status === "merged") {
    return (
      <Card title="This profile was merged">
        <p>
          {id} was merged into{" "}
          <Link className="font-semibold text-tiger hover:underline" href={`/fan?id=${page.mergedInto}`}>
            {page.mergedInto}
          </Link>
          . The old ID is kept so nothing that referenced it breaks.
        </p>
      </Card>
    );
  }

  const { profile: f, interactions, links, sourceRecords, reviews } = page;
  const purchases = interactions.filter((i) => i.interaction_type !== "match_attendance" && i.is_completed);
  const linkOf = new Map(links.map((l) => [`${l.source_name}|${l.source_record_id}`, l]));

  const records: Array<{ source: string; id: string; row: Record<string, unknown> }> = [];
  const add = (source: string, key: string, rows: Record<string, unknown>[]) =>
    rows.forEach((row) => records.push({ source, id: String(row[key]), row }));
  add("ticketing", "ticket_id", sourceRecords.ticketing);
  add("membership", "membership_id", sourceRecords.membership);
  add("merchandise", "transaction_id", sourceRecords.merchandise);
  add("experiences", "booking_id", sourceRecords.experiences);

  return (
    <>
      <Link href="/fans" className="text-sm text-steel hover:text-tiger">
        ← All fans
      </Link>
      <div className="mb-6 mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{fullName(f)}</h1>
        <StageBadge stage={f.lifecycle_stage} />
        <span className="font-mono text-sm text-steel">{f.crm_person_id}</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Personal information">
          <Field label="Email">{f.email ?? "—"}</Field>
          <Field label="Phone">{f.phone ?? "—"}</Field>
          <Field label="City">{f.city ?? "—"}</Field>
          <Field label="Profile created">{fmtDate(f.created_at)}</Field>
        </Card>

        <Card title="Behaviour (calculated from the data)">
          <Field label="Recency">{f.recency_days === null ? "—" : `${num(f.recency_days)} days since last activity`}</Field>
          <Field label="Frequency">{f.frequency} purchases</Field>
          <Field label="Monetary value">{eur(f.monetary)}</Field>
          <Field label="Tickets · merchandise · experiences">
            {f.ticket_purchases} · {f.merch_purchases} · {f.experiences}
          </Field>
          <Field label="Matches attended">{f.matches_attended}</Field>
          <Field label="Last activity">{fmtDate(f.last_activity)}</Field>
        </Card>

        <Card title="Consent and reachability">
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Pill ok={f.email_consent}>Email consent</Pill>
            <Pill ok={f.sms_consent}>SMS consent</Pill>
            <Pill ok={f.has_usable_email}>Email address</Pill>
            <Pill ok={f.has_usable_phone}>Phone number</Pill>
          </div>
          <Field label="Can receive marketing email">{f.reachable_by_email ? "Yes" : "No"}</Field>
          <Field label="Can receive marketing SMS">{f.reachable_by_sms ? "Yes" : "No"}</Field>
          <p className="mt-3 text-xs text-steel">
            Needs consent AND a usable address. If any source says no, the answer is no.
          </p>
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-sm font-bold uppercase tracking-wider text-tiger">Purchase history</h2>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>Date</th>
              <th className={th}>Type</th>
              <th className={th}>Detail</th>
              <th className={th}>Source ID</th>
              <th className={`${th} text-right`}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {purchases.map((i) => (
              <tr key={i.interaction_id}>
                <td className={td}>{fmtDate(i.interaction_date)}</td>
                <td className={td}>{TYPE_LABEL[i.interaction_type]}</td>
                <td className={`${td} text-white/70`}>{i.detail ?? "—"}</td>
                <td className={`${td} font-mono text-xs`}>{i.source_record_id}</td>
                <td className={`${td} text-right`}>{eur(i.amount)}</td>
              </tr>
            ))}
            {purchases.length === 0 && (
              <tr>
                <td className={`${td} text-center text-steel`} colSpan={5}>
                  No completed purchases yet. This fan is a prospect.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableWrap>

      <h2 className="mb-3 mt-8 text-sm font-bold uppercase tracking-wider text-tiger">Interactions timeline</h2>
      <Card>
        <ol className="space-y-3">
          {interactions.map((i) => (
            <li key={i.interaction_id} className="flex gap-3 text-sm">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-tiger" />
              <div>
                <span className="text-steel">{fmtDate(i.interaction_date)}</span> ·{" "}
                <span className="font-semibold">{TYPE_LABEL[i.interaction_type]}</span>
                {i.detail && <span className="text-white/70"> · {i.detail}</span>}
                {!i.is_completed && <span className="ml-2 rounded bg-white/10 px-1.5 text-xs text-steel">not completed</span>}
                <span className="ml-2 text-xs text-steel">({SOURCE_LABEL[i.source_name]})</span>
              </div>
            </li>
          ))}
          {interactions.length === 0 && <li className="text-sm text-steel">No interactions recorded.</li>}
        </ol>
      </Card>

      <h2 className="mb-3 mt-8 text-sm font-bold uppercase tracking-wider text-tiger">
        Original source records and identity matching
      </h2>
      <p className="mb-3 text-sm text-steel">
        Exactly as each system sent them (nothing cleaned or changed), with how each one was matched to this person.
      </p>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>Source</th>
              <th className={th}>Source ID</th>
              <th className={th}>Name as received</th>
              <th className={th}>Email as received</th>
              <th className={th}>Phone as received</th>
              <th className={th}>How it was matched</th>
              <th className={`${th} text-right`}>Confidence</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => {
              const l = linkOf.get(`${r.source}|${r.id}`);
              return (
                <tr key={`${r.source}|${r.id}`}>
                  <td className={td}>{SOURCE_LABEL[r.source]}</td>
                  <td className={`${td} font-mono text-xs`}>{r.id}</td>
                  <td className={td}>{[r.row.first_name, r.row.last_name].filter(Boolean).map(String).join(" ") || "—"}</td>
                  <td className={`${td} font-mono text-xs`}>{r.source === "experiences" ? <span className="text-steel">(no email in this source)</span> : str(r.row.email)}</td>
                  <td className={`${td} font-mono text-xs`}>{str(r.row.phone)}</td>
                  <td className={td}>
                    {l ? METHOD_LABEL[l.match_method] ?? l.match_method : "—"}
                    {l?.review_flag && <span className="ml-1 text-tiger">⚑</span>}
                  </td>
                  <td className={`${td} text-right`}>{l ? Number(l.match_confidence).toFixed(2) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableWrap>

      {reviews.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-sm font-bold uppercase tracking-wider text-tiger">Identity review notes</h2>
          <Card>
            <ul className="space-y-2 text-sm">
              {reviews.map((r) => (
                <li key={r.review_id}>
                  <span className="font-semibold">{REASON_LABEL[r.match_reason] ?? r.match_reason}</span>
                  <span className="text-steel">
                    {" "}
                    · record {r.source_record_id} · {r.status}
                  </span>
                  {r.candidate_person_id && r.candidate_person_id !== f.crm_person_id && r.crm_person_id === f.crm_person_id && (
                    <>
                      {" "}
                      · possible duplicate:{" "}
                      <Link className="text-tiger hover:underline" href={`/fan?id=${r.candidate_person_id}`}>
                        {r.candidate_person_id}
                      </Link>
                    </>
                  )}
                  {r.candidate_person_id === f.crm_person_id && r.crm_person_id !== f.crm_person_id && (
                    <>
                      {" "}
                      · raised from{" "}
                      <Link className="text-tiger hover:underline" href={`/fan?id=${r.crm_person_id}`}>
                        {r.crm_person_id}
                      </Link>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}
