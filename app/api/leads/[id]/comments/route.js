import { NextResponse } from "next/server";
import { getValue, setValue } from "@/lib/store";

const LEADS_KEY = "nesta:leads";

function isAdmin(req) {
  const passcode = req.headers.get("x-admin-passcode");
  return Boolean(process.env.ADMIN_PASSCODE) && passcode === process.env.ADMIN_PASSCODE;
}

// Either the Nesta team (admin passcode) or the submitting consultancy
// (matching referral code) can post a comment on a lead, at any status —
// unlike edits, conversation should stay open even after work has started.
export async function POST(req, { params }) {
  const { id } = params;
  const body = await req.json().catch(() => ({}));
  const text = String(body.text || "").trim();
  if (!text) {
    return NextResponse.json({ error: "Comment text is required." }, { status: 400 });
  }

  const leads = await getValue(LEADS_KEY, []);
  const idx = leads.findIndex((l) => l.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Lead not found." }, { status: 404 });
  }
  const lead = leads[idx];

  let author;
  if (isAdmin(req)) {
    author = "Nesta Team";
  } else {
    const partnerCode = String(body.partnerCode || "").toUpperCase();
    if (!partnerCode || partnerCode !== lead.partnerCode) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }
    author = body.authorName ? String(body.authorName) : lead.partnerName;
  }

  const comment = { id: "C" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), author, text, createdAt: Date.now() };
  const updated = { ...lead, comments: [...(lead.comments || []), comment] };
  leads[idx] = updated;
  await setValue(LEADS_KEY, leads);
  return NextResponse.json(updated);
}
