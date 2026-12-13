import { supabaseAdmin } from "@/lib/supabase-admin";
import { num } from "@/lib/format";
import { Card, Kpi, PageTitle, TableWrap, td, th } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Journey" };

const STATUS_LABEL: Record<string, string> = {
  sent: "Receives the journey",
  control: "Control group (held back)",
  excluded_member: "Excluded: active member",
  excluded_no_consent: "Excluded: no email consent or no usable email",
};

async function load() {
  const db = supabaseAdmin();
  const count = async (status?: string) => {
    let q = db.from("v_journey_first_ticket").select("crm_person_id", { count: "exact", head: true });
    if (status) q = q.eq("planned_status", status);
    const r = await q;
    if (r.error) throw new Error(r.error.message);
    return r.count ?? 0;
  };
  const [entered, sent, control, member, noConsent] = await Promise.all([
    count(),
    count("sent"),
    count("control"),
    count("excluded_member"),
    count("excluded_no_consent"),
  ]);
  const recorded = await db
    .from("journey_enrolment")
    .select("enrolment_id", { count: "exact", head: true })
    .eq("journey_key", "first_time_ticket_buyer");
  const sample = await db
    .from("v_journey_first_ticket")
    .select("crm_person_id, first_name, purchase_date, trigger_ticket_id, planned_status")
    .order("purchase_date", { ascending: false })
    .limit(25);
  if (sample.error) throw new Error(sample.error.message);
  return {
    entered, sent, control, member, noConsent,
    recorded: recorded.count ?? 0,
    sample: sample.data as {
      crm_person_id: string; first_name: string | null; purchase_date: string;
      trigger_ticket_id: string; planned_status: string;
    }[],
  };
}

export default async function JourneyPage() {
  let d: Awaited<ReturnType<typeof load>> | null = null;
  let problem = "";
  try {
    d = await load();
  } catch (e) {
    problem = e instanceof Error ? e.message : "Unknown error";
  }

  return (
    <>
      <PageTitle
        title="Journey: First-Time Ticket Buyer"
        subtitle="Turn a first match ticket into a second purchase. Rules are checked in the database, in a fixed order."
      />

      {!d && (
        <Card title="Journey not set up yet">
          <p className="text-sm">
            The database does not have the journey yet. Run <code>supabase/journey.sql</code> in the Supabase SQL
            Editor, then reload this page.
          </p>
          <p className="mt-2 text-xs text-steel">Technical detail: {problem}</p>
        </Card>
      )}

      {d && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Entered" value={num(d.entered)} hint="First and only ticket bought in the last 60 days" />
            <Kpi label="Excluded" value={num(d.member + d.noConsent)} hint={`${num(d.member)} members · ${num(d.noConsent)} without email consent`} />
            <Kpi label="Control group" value={num(d.control)} hint="Held back to measure the real effect (about 10%)" />
            <Kpi label="Receives journey" value={num(d.sent)} hint="Consented, not a member, not in control" />
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <Card title="The rules (checked in this order)">
              <ol className="list-decimal space-y-2 pl-5 text-sm">
                <li><b>Entry:</b> exactly one completed ticket purchase ever, bought in the 60 days before the as-of date.</li>
                <li><b>Exclusion:</b> active members are removed. They already have a stronger relationship with the club.</li>
                <li><b>Exclusion:</b> no email consent or no usable email. Consent is enforced in the query, never in the message.</li>
                <li><b>Control:</b> the remaining fans are put in a fixed order using a code made from the CRM ID, and the first 10% (rounded up, so never zero) are held back. The same fans always end up in the same group.</li>
                <li><b>Everyone else</b> receives the journey.</li>
              </ol>
              <p className="mt-3 text-xs text-steel">
                {num(d.recorded)} decisions are recorded in the journey_enrolment table. A fan can only enter once.
              </p>
            </Card>

            <Card title="The journey (what the fan receives)">
              <ul className="space-y-3 text-sm">
                <li><b>Day 1, email:</b> “Welcome to the Tigers family”. Thanks them for the first match and shows what the club offers (stadium tour, shop).</li>
                <li><b>Day 7, email:</b> “Your next match”. Invitation to the next home game.</li>
                <li><b>Day 21, email:</b> “Join as a member”. Only if they have not bought again.</li>
              </ul>
              <p className="mt-3 text-sm"><b>Exit:</b> the fan leaves the journey the moment they buy again or join as a member.</p>
              <p className="mt-2 text-sm"><b>Success measure:</b> share who buy a second time within 60 days, treated group against control group.</p>
              <p className="mt-3 rounded bg-white/5 p-2 text-xs text-steel">
                No emails are sent from this CRM. The journey is defined, decided and recorded, which is what an
                activation tool would use.
              </p>
            </Card>
          </div>

          <h2 className="mb-3 mt-8 text-sm font-bold uppercase tracking-wider text-tiger">Latest fans entering the journey</h2>
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>CRM ID</th>
                  <th className={th}>First name</th>
                  <th className={th}>Ticket</th>
                  <th className={th}>Bought on</th>
                  <th className={th}>Decision</th>
                </tr>
              </thead>
              <tbody>
                {d.sample.map((r) => (
                  <tr key={r.crm_person_id}>
                    <td className={`${td} font-mono text-tiger`}>{r.crm_person_id}</td>
                    <td className={td}>{r.first_name ?? "-"}</td>
                    <td className={td}>{r.trigger_ticket_id}</td>
                    <td className={td}>{r.purchase_date}</td>
                    <td className={td}>{STATUS_LABEL[r.planned_status] ?? r.planned_status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </>
      )}
    </>
  );
}
