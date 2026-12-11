/**
 * Writes the synthetic data to /data.
 * Run with:  npm run generate
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generate, type Row } from "./generator";

function csvCell(v: string | number | boolean | null): string {
  if (v === null) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows: Row[]): string {
  const cols = Object.keys(rows[0]).filter((c) => !c.startsWith("_"));
  const lines = [cols.join(",")];
  for (const r of rows) lines.push(cols.map((c) => csvCell(r[c])).join(","));
  return lines.join("\n") + "\n";
}

const out = join(process.cwd(), "data");
mkdirSync(out, { recursive: true });
const g = generate();

writeFileSync(join(out, "ticketing.csv"), toCsv(g.ticketing));
writeFileSync(join(out, "membership.csv"), toCsv(g.membership));
writeFileSync(join(out, "merchandise.csv"), toCsv(g.merchandise));
writeFileSync(join(out, "experiences.csv"), toCsv(g.experiences));
writeFileSync(join(out, "ground_truth.json"), JSON.stringify(g.groundTruth, null, 1) + "\n");
writeFileSync(
  join(out, "defects.json"),
  JSON.stringify({ summary: g.defectSummary, details: g.defects }, null, 1) + "\n",
);

console.log("Rows written:");
console.log("  ticketing   ", g.ticketing.length);
console.log("  membership  ", g.membership.length);
console.log("  merchandise ", g.merchandise.length);
console.log("  experiences ", g.experiences.length);
console.log("  people (ground truth)", g.groundTruth.people.length);
console.log("Defects planted:", g.defectSummary);
