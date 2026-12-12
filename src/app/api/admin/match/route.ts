import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { runMatching } from "@/lib/matcher-db";

/**
 * POST /api/admin/match            -> resolve any source records that are not linked yet
 * POST /api/admin/match {reset:true} -> clear all matching decisions and rebuild from scratch
 * Source records are only read, never changed.
 */
export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  const body = (await req.json().catch(() => ({}))) as { reset?: boolean };
  try {
    const result = await runMatching(supabaseAdmin(), { reset: body.reset === true });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
