import Link from "next/link";
import { getDashboard } from "@/lib/data";
import { eur, num, fmtDate, fullName, SOURCE_LABEL, STAGE_LABEL, TYPE_LABEL, pct } from "@/lib/format";
import { BarRow, Card, Kpi, PageTitle, TableWrap, td, th } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

const STAGE_ORDER = ["member", "repeat_customer", "customer", "lapsed", "prospect"];

export default async function Dashboard() {
  const { summary: s, lifecycle, revenue, recent } = await getDashboard();
  const stageCount = new Map(lifecycle.map((l) => [l.lifecycle_stage, l.fans]));
  const maxStage = Math.max(...STAGE_ORDER.map((k) => stageCount.get(k) ?? 0));
  const maxRevenue = Math.max(...revenue.map((r) => r.revenue));

  return (
    <>
      <PageTitle title="Dashboard" subtitle="One Club. One Fan. One Experience." />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Total fans" value={num(s.total_fans)} hint="Unified profiles (one per person)" />
        <Kpi
          label="Active customers"
          value={num(s.active_customers)}
          hint={`${pct(s.active_customers, s.total_fans)} of fans · customers, repeat customers and members`}
        />
        <Kpi label="Members" value={num(s.members)} hint="Active club membership" />
        <Kpi label="Total revenue" value={eur(s.total_revenue)} hint="Tickets, memberships, merchandise, experiences" />
      </div>

      <h2 className="mb-3 mt-8 text-sm font-bold uppercase tracking-wider text-tiger">Key customer metrics</h2>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Average spend" value={eur(s.avg_spend_per_customer)} hint="Per fan who has bought" />
        <Kpi label="Average purchases" value={String(s.avg_purchases_per_customer)} hint="Per fan who has bought (frequency)" />
        <Kpi label="Average recency" value={`${num(s.avg_recency_days)} days`} hint="Since last activity, as of the data date" />
        <Kpi
          label="Reachable by email"
          value={num(s.reachable_by_email)}
          hint={`${pct(s.reachable_by_email, s.total_fans)} · consent and a usable address`}
        />
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <Card title="Fans by lifecycle stage">
          {STAGE_ORDER.map((k) => (
            <BarRow key={k} label={STAGE_LABEL[k]} value={stageCount.get(k) ?? 0} max={maxStage} display={num(stageCount.get(k) ?? 0)} />
          ))}
        </Card>
        <Card title="Revenue by source">
          {revenue.map((r) => (
            <BarRow
              key={r.source_name}
              label={SOURCE_LABEL[r.source_name] ?? r.source_name}
              value={r.revenue}
              max={maxRevenue}
              display={eur(r.revenue)}
            />
          ))}
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-sm font-bold uppercase tracking-wider text-tiger">Recent activity</h2>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>Date</th>
              <th className={th}>Fan</th>
              <th className={th}>Activity</th>
              <th className={th}>Detail</th>
              <th className={`${th} text-right`}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {recent.map((r, i) => (
              <tr key={i}>
                <td className={td}>{fmtDate(r.interaction_date)}</td>
                <td className={td}>
                  <Link href={`/fan?id=${r.crm_person_id}`} className="font-semibold text-tiger hover:underline">
                    {fullName(r)}
                  </Link>
                </td>
                <td className={td}>{TYPE_LABEL[r.interaction_type] ?? r.interaction_type}</td>
                <td className={`${td} text-white/70`}>{r.detail ?? "—"}</td>
                <td className={`${td} text-right`}>{r.amount > 0 ? eur(r.amount) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
    </>
  );
}
