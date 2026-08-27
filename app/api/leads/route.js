import { NextResponse } from "next/server";
import { getValue, setValue } from "@/lib/store";

const LEADS_KEY = "nesta:leads";
const PARTNERS_KEY = "nesta:partners";

function genId() {
  return "L" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// GET /api/leads?code=PARTNERCODE  -> that partner's own leads (no admin needed)
// GET /api/leads                   -> all leads, requires x-admin-passcode header
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const leads = await getValue(LEADS_KEY, []);

  if (code) {
    return NextResponse.json(leads.filter((l) => l.partnerCode === code.toUpperCase()));
  }

  const passcode = req.headers.get("x-admin-passcode");
  if (!process.env.ADMIN_PASSCODE || passcode !== process.env.ADMIN_PASSCODE) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  return NextResponse.json(leads);
}

// Public: any counsellor holding a valid referral code can submit a lead.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const required = ["partnerCode", "counsellorName", "studentName", "contact", "course", "destinationCity", "intake"];
  for (const field of required) {
    if (!body?.[field] || !String(body[field]).trim()) {
      return NextResponse.json({ error: `${field} is required.` }, { status: 400 });
    }
  }

  const partners = await getValue(PARTNERS_KEY, {});
  const code = String(body.partnerCode).toUpperCase();
  const partner = partners[code];
  if (!partner) {
    return NextResponse.json({ error: "Unrecognized referral code." }, { status: 404 });
  }
  const lockedCounsellors = (partner.lockedCounsellors || []).map((n) => n.toLowerCase());
  if (lockedCounsellors.includes(String(body.counsellorName).trim().toLowerCase())) {
    return NextResponse.json(
      { error: "Your Partner Admin has locked your ability to submit leads. Contact them for access." },
      { status: 403 }
    );
  }

  const leads = await getValue(LEADS_KEY, []);
  const now = Date.now();
  const lead = {
    id: genId(),
    partnerCode: code,
    partnerName: partner.name,
    counsellorName: body.counsellorName,
    studentName: body.studentName,
    contact: body.contact,
    course: body.course,
    destinationCity: body.destinationCity,
    intake: body.intake,
    budgetRange: body.budgetRange || "Not sure yet",
    propertyType: body.propertyType || "No preference",
    notes: body.notes || "",
    internalNote: "",
    status: "New",
    statusHistory: [{ status: "New", changedAt: now }],
    comments: [],
    createdAt: now,
  };
  leads.push(lead);
  await setValue(LEADS_KEY, leads);
  return NextResponse.json(lead, { status: 201 });
}
