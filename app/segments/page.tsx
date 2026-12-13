import { getSegments } from "@/lib/data";
import { num, pct } from "@/lib/format";
import { Card, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Segments" };

/** Turn the saved JSON rules into sentences a marketer can read. */
function describe(criteria: Record<string, unknown>): string[] {
  const out: string[] = [];
  const c = criteria;
  if (c.bought_ticket_for_played_match) out.push("Bought a ticket for a match that has already been played");
  if (c.min_matches_attended)
    out.push(
      `Attended at least ${c.min_matches_attended} matches${c.attended_within_months ? ` in the last ${c.attended_within_months} months` : ""}`,
    );
  if (c.no_attendance_within_months) out.push(`Has not attended any match in the last ${c.no_attendance_within_months} months`);
  if (c.no_merch_within_months) out.push(`Has bought no merchandise in the last ${c.no_merch_within_months} months`);
  if (Array.isArray(c.lifecycle_in)) out.push(`Lifecycle stage is ${(c.lifecycle_in as string[]).join(" or ")}`);
  if (c.min_total_spend) out.push(`Has spent at least €${c.min_total_spend} in total`);
  return out;
}

export default async function SegmentsPage() {
  const { segments, totalFans } = await getSegments();
  return (
    <>
      <PageTitle
        title="Segments"
        subtitle="Saved as rules, calculated live from the database. Counts change when the data changes."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {segments.map((s) => (
          <Card key={s.segment_id} className="flex flex-col">
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-xl font-black tracking-tight">{s.name}</h2>
              <span className="rounded border border-tiger px-2 py-0.5 text-xs font-bold uppercase text-tiger">{s.channel}</span>
            </div>

            <p className="mt-4 text-5xl font-black tracking-tight text-tiger">{num(s.count)}</p>
            <p className="text-sm text-steel">
              fans in this audience right now · {pct(s.count, totalFans)} of all {num(totalFans)} fans
            </p>

            <p className="mt-4 text-sm text-white/80">{s.description}</p>

            <h3 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wider text-steel">Criteria</h3>
            <ul className="space-y-1 text-sm">
              {describe(s.criteria).map((line) => (
                <li key={line} className="flex gap-2">
                  <span className="text-tiger">▸</span>
                  {line}
                </li>
              ))}
              <li className="flex gap-2 text-white/80">
                <span className="text-tiger">▸</span>
                Has {s.channel === "email" ? "email" : "SMS"} marketing consent and a usable {s.channel === "email" ? "email address" : "phone number"}
                <span className="ml-1 rounded bg-tiger/20 px-1.5 text-xs font-semibold text-tiger">always applied</span>
              </li>
            </ul>

            <h3 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wider text-steel">Marketing action</h3>
            <p className="text-sm">{s.marketing_action}</p>

            <details className="mt-4 text-xs text-steel">
              <summary className="cursor-pointer hover:text-white">Saved rule (JSON)</summary>
              <pre className="mt-2 overflow-x-auto rounded bg-black/40 p-3 text-white/80">{JSON.stringify(s.criteria, null, 2)}</pre>
            </details>

            <div className="mt-auto pt-5">
              <a
                href={`/api/segment-export?id=${s.segment_id}`}
                className="inline-block rounded bg-tiger px-5 py-2 text-sm font-bold text-ink hover:opacity-90"
              >
                Export CSV
              </a>
              <p className="mt-2 text-xs text-steel">
                The file has {num(s.count)} rows, matching the count above. Only ID, first name and {s.channel === "email" ? "email" : "phone"} are
                exported: the minimum a campaign needs.
              </p>
            </div>
          </Card>
        ))}
      </div>

      <Card title="Consent is not optional" className="mt-6">
        <p className="text-sm text-white/80">
          Every audience above is built by one database function that always requires consent for the channel and a
          usable address. It is part of the query itself, not a filter someone can switch off, and the CSV export uses
          the same function. Fans who have opted out of any source can never appear in a segment.
        </p>
      </Card>
    </>
  );
}
