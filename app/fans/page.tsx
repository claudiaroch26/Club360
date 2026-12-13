import Link from "next/link";
import { listFans, PAGE_SIZE, STAGES } from "@/lib/data";
import { eur, fmtDate, fullName, num, STAGE_LABEL } from "@/lib/format";
import { PageTitle, Pill, StageBadge, TableWrap, td, th } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fans" };

type Search = { q?: string; stage?: string; page?: string };

function href(params: Search) {
  const p = new URLSearchParams();
  if (params.q) p.set("q", params.q);
  if (params.stage) p.set("stage", params.stage);
  if (params.page && params.page !== "1") p.set("page", params.page);
  const s = p.toString();
  return s ? `/fans?${s}` : "/fans";
}

export default async function FansPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const { rows, total, page, search } = await listFans({
    q: sp.q,
    stage: sp.stage,
    page: Number(sp.page) || 1,
  });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <PageTitle title="Fans" subtitle={`${num(total)} ${total === 1 ? "fan" : "fans"}${search ? ` matching “${search}”` : ""}${sp.stage ? ` · ${STAGE_LABEL[sp.stage] ?? sp.stage}` : ""}`} />

      <form action="/fans" className="mb-4 flex flex-wrap gap-2">
        <input
          name="q"
          defaultValue={search}
          placeholder="Search name, email or CRM ID…"
          className="min-w-0 flex-1 rounded border border-steel bg-transparent px-3 py-2 text-sm outline-none focus:border-tiger"
        />
        {sp.stage && <input type="hidden" name="stage" value={sp.stage} />}
        <button className="rounded bg-tiger px-5 py-2 text-sm font-bold text-ink">Search</button>
        {(search || sp.stage) && (
          <Link href="/fans" className="rounded border border-steel px-4 py-2 text-sm text-white/80 hover:bg-white/10">
            Clear
          </Link>
        )}
      </form>

      <div className="mb-4 flex flex-wrap gap-2">
        {STAGES.map((st) => (
          <Link
            key={st}
            href={href({ q: search, stage: sp.stage === st ? undefined : st })}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              sp.stage === st ? "border-tiger bg-tiger text-ink" : "border-white/20 text-white/80 hover:bg-white/10"
            }`}
          >
            {STAGE_LABEL[st]}
          </Link>
        ))}
      </div>

      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>CRM ID</th>
              <th className={th}>Name</th>
              <th className={th}>Email</th>
              <th className={th}>Lifecycle</th>
              <th className={th}>Consent</th>
              <th className={`${th} text-right`}>Total spend</th>
              <th className={th}>Last activity</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f.crm_person_id} className="hover:bg-white/5">
                <td className={`${td} font-mono text-xs`}>
                  <Link href={`/fan?id=${f.crm_person_id}`} className="text-tiger hover:underline">
                    {f.crm_person_id}
                  </Link>
                </td>
                <td className={td}>
                  <Link href={`/fan?id=${f.crm_person_id}`} className="font-semibold hover:text-tiger">
                    {fullName(f)}
                  </Link>
                </td>
                <td className={`${td} text-white/70`}>{f.email ?? <span className="text-steel">no email</span>}</td>
                <td className={td}>
                  <StageBadge stage={f.lifecycle_stage} />
                </td>
                <td className={td}>
                  <div className="flex flex-wrap gap-1">
                    <Pill ok={f.email_consent}>Email</Pill>
                    <Pill ok={f.sms_consent}>SMS</Pill>
                  </div>
                </td>
                <td className={`${td} text-right`}>{eur(f.monetary)}</td>
                <td className={td}>{fmtDate(f.last_activity)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td className={`${td} text-center text-steel`} colSpan={7}>
                  No fans match this search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableWrap>

      <div className="mt-4 flex items-center justify-between text-sm text-white/70">
        <span>
          Page {page} of {pages}
        </span>
        <div className="flex gap-2">
          {page > 1 && (
            <Link className="rounded border border-white/20 px-3 py-1 hover:bg-white/10" href={href({ q: search, stage: sp.stage, page: String(page - 1) })}>
              ← Previous
            </Link>
          )}
          {page < pages && (
            <Link className="rounded border border-white/20 px-3 py-1 hover:bg-white/10" href={href({ q: search, stage: sp.stage, page: String(page + 1) })}>
              Next →
            </Link>
          )}
        </div>
      </div>
    </>
  );
}
