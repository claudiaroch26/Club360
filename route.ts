import { getSegmentExport } from "@/lib/data";

/**
 * GET /api/segments/:id/export  ->  CSV of the segment's CURRENT audience.
 * Uses the same database function as the on-screen count, so consent is always enforced,
 * and the row count always matches. Only the fields a campaign needs are exported.
 */
const cell = (v: string | null) => {
  const s = v ?? "";
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const segmentId = Number(id);
  if (!Number.isInteger(segmentId)) return new Response("Bad segment id", { status: 400 });

  const result = await getSegmentExport(segmentId);
  if (!result) return new Response("Segment not found", { status: 404 });

  const { segment, rows } = result;
  const contactColumn = segment.channel === "sms" ? "phone" : "email";
  const lines = [["crm_person_id", "first_name", contactColumn].join(",")];
  for (const r of rows) {
    lines.push([cell(r.crm_person_id), cell(r.first_name), cell(segment.channel === "sms" ? r.phone : r.email)].join(","));
  }
  const filename = segment.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

  return new Response(lines.join("\n") + "\n", {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}.csv"`,
      "cache-control": "no-store",
    },
  });
}
