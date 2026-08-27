import { NextResponse } from "next/server";
import { getValue, setValue } from "@/lib/store";
import { hashPassword, verifyPassword } from "@/lib/hash";

const PARTNERS_KEY = "nesta:partners";

export async function POST(req, { params }) {
  const code = String(params.code || "").toUpperCase();
  const body = await req.json().catch(() => ({}));
  const partners = await getValue(PARTNERS_KEY, {});
  const partner = partners[code];
  if (!partner) {
    return NextResponse.json({ error: "Unknown referral code." }, { status: 404 });
  }

  // First person to do this for a given code becomes its Partner Admin.
  // Share the "claim" step's instructions only with the actual manager —
  // whoever sets the password first gets the elevated view.
  if (body.action === "claim") {
    if (partner.adminPasswordHash) {
      return NextResponse.json(
        { error: "Partner Admin access is already set up for this code. Ask Nesta to reset it if needed." },
        { status: 409 }
      );
    }
    const password = String(body.password || "");
    if (password.length < 6) {
      return NextResponse.json({ error: "Choose a password of at least 6 characters." }, { status: 400 });
    }
    partner.adminPasswordHash = hashPassword(password);
    partners[code] = partner;
    await setValue(PARTNERS_KEY, partners);
    return NextResponse.json({ ok: true, name: partner.name });
  }

  if (body.action === "login") {
    if (!partner.adminPasswordHash) {
      return NextResponse.json({ error: "Partner Admin access hasn't been set up yet for this code." }, { status: 404 });
    }
    if (!verifyPassword(body.password, partner.adminPasswordHash)) {
      return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
    }
    return NextResponse.json({ ok: true, name: partner.name });
  }

  // Every action below requires a valid Partner Admin password on every
  // request — the browser holding it in memory is not treated as proof.
  if (!verifyPassword(body.password, partner.adminPasswordHash)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  if (body.action === "toggleCounsellorLock") {
    const name = String(body.counsellorName || "").trim();
    if (!name) return NextResponse.json({ error: "Counsellor name is required." }, { status: 400 });
    const locked = new Set(partner.lockedCounsellors || []);
    if (body.locked) locked.add(name);
    else locked.delete(name);
    partner.lockedCounsellors = Array.from(locked);
    partners[code] = partner;
    await setValue(PARTNERS_KEY, partners);
    return NextResponse.json({ ok: true, lockedCounsellors: partner.lockedCounsellors });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
