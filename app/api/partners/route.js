import { NextResponse } from "next/server";
import { getValue, setValue } from "@/lib/store";

const PARTNERS_KEY = "nesta:partners";

function genCode(name) {
  const slug = (name || "").trim().toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6) || "PARTNER";
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${slug}-${num}`;
}

// Public: needed so the partner code-entry screen can validate a code
// and show the consultancy's name. Codes are meant to be shared with the
// consultancy they belong to, so this isn't sensitive — but the admin
// password hash and full lock list stay server-side; only a boolean and
// the locked-counsellor names (needed to grey out their submit form) go out.
export async function GET() {
  const partners = await getValue(PARTNERS_KEY, {});
  const safe = {};
  for (const [code, p] of Object.entries(partners)) {
    safe[code] = {
      name: p.name,
      createdAt: p.createdAt,
      hasAdminPassword: Boolean(p.adminPasswordHash),
      lockedCounsellors: p.lockedCounsellors || [],
    };
  }
  return NextResponse.json(safe);
}

// Admin-only: creating a new partner code requires the server-side passcode,
// which never ships to the browser (unlike the earlier prototype).
export async function POST(req) {
  const passcode = req.headers.get("x-admin-passcode");
  if (!process.env.ADMIN_PASSCODE || passcode !== process.env.ADMIN_PASSCODE) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const name = (body?.name || "").trim();
  if (!name) {
    return NextResponse.json({ error: "Partner name is required." }, { status: 400 });
  }
  const partners = await getValue(PARTNERS_KEY, {});
  const code = genCode(name);
  partners[code] = { name, createdAt: Date.now() };
  await setValue(PARTNERS_KEY, partners);
  return NextResponse.json({ code, name });
}
