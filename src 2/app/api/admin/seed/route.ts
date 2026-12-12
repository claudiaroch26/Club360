import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireAdmin } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { parseCsv } from "@/lib/csv";
import { SOURCES, mapRow, nullReport, type DbRow } from "@/lib/sources";

/**
 * POST /api/admin/seed
 * Loads the four synthetic CSV files (committed in /data) into the source tables.
 * Safe to run many times: rows are matched on their original source ID (upsert),
 * so running it twice never creates duplicates.
 */
export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  const db = supabaseAdmin();
  const report: Record<string, unknown> = {};

  for (const cfg of SOURCES) {
    const text = await readFile(path.join(process.cwd(), "data", cfg.file), "utf8");
    const raw = parseCsv(text);

    const rows: DbRow[] = [];
    const rejected: Array<{ id: string; reason: string }> = [];
    for (const r of raw) {
      const res = mapRow(cfg, r);
      if (res.row) rows.push(res.row);
      else rejected.push({ id: r[cfg.key], reason: res.error ?? "unknown" });
    }

    let loaded = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      const { error } = await db.from(cfg.table).upsert(chunk, { onConflict: cfg.key });
      if (error) {
        return NextResponse.json(
          { error: `Failed loading ${cfg.table}: ${error.message}`, report },
          { status: 500 },
        );
      }
      loaded += chunk.length;
    }

    const { count } = await db.from(cfg.table).select("*", { count: "exact", head: true });
    report[cfg.table] = {
      rows_in_csv: raw.length,
      loaded,
      rejected: rejected.length,
      rejected_details: rejected.slice(0, 10),
      rows_now_in_database: count,
      nulls_per_column: nullReport(rows),
    };
  }

  return NextResponse.json({ ok: true, report });
}
