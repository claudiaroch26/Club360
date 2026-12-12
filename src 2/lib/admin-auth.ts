import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

const sha = (s: string) => createHash("sha256").update(s).digest();

/**
 * The site is public, but anything that WRITES data needs the ADMIN_TOKEN
 * (set in Vercel). Returns an error response if the token is wrong, or null if OK.
 */
export function requireAdmin(req: Request): NextResponse | null {
  const expected = process.env.ADMIN_TOKEN;
  if (!expected) {
    return NextResponse.json({ error: "ADMIN_TOKEN is not configured on the server." }, { status: 500 });
  }
  const given = req.headers.get("x-admin-token") ?? "";
  if (!timingSafeEqual(sha(given), sha(expected))) {
    return NextResponse.json({ error: "Wrong admin token." }, { status: 401 });
  }
  return null;
}
