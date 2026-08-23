import { NextResponse } from "next/server";
import { getValue, setValue } from "@/lib/store";

const LEADS_KEY = "nesta:leads";

// Fields a partner may edit themselves. Status and internal notes are
// deliberately excluded — those are the Nesta team's side of things.
const PARTNER_EDITABLE_FIELDS = [
  "counsellorName", "studentName", "contact", "course",
  "destinationCity", "intake", "budgetRange", "propertyType", "notes",
];

function isAdmin(req) {
  const passcode = req.headers.get("x-admin-passcode");
  return Boolean(process.env.ADMIN_PASSCODE) && passcode === process.env.ADMIN_PASSCODE;
}

export async function PATCH(req, { params }) {
  const { id } = params;
  const body = await req.json().catch(() => ({}));
  const leads = await getValue(LEADS_KEY, []);
  const idx = leads.findIndex((l) => l.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Lead not found." }, { status: 404 });
  }
  const lead = leads[idx];

  // The Nesta team can update anything (status, internal notes, corrections).
  if (isAdmin(req)) {
    leads[idx] = { ...lead, ...body };
    await setValue(LEADS_KEY, leads);
    return NextResponse.json(leads[idx]);
  }

  // Otherwise, this must be the submitting consultancy editing their own
  // lead — verified by referral code — and only while it's still New.
  const partnerCode = String(body.partnerCode || "").toUpperCase();
  if (!partnerCode || partnerCode !== lead.partnerCode) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (lead.status !== "New") {
    return NextResponse.json(
      { error: "This lead is already being worked on and can no longer be edited." },
      { status: 409 }
    );
  }
  const patch = {};
  for (const key of PARTNER_EDITABLE_FIELDS) {
    if (key in body) patch[key] = body[key];
  }
  leads[idx] = { ...lead, ...patch };
  await setValue(LEADS_KEY, leads);
  return NextResponse.json(leads[idx]);
}

export async function DELETE(req, { params }) {
  const { id } = params;
  const { searchParams } = new URL(req.url);
  const leads = await getValue(LEADS_KEY, []);
  const idx = leads.findIndex((l) => l.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Lead not found." }, { status: 404 });
  }
  const lead = leads[idx];

  // The Nesta team can delete any lead (e.g. cleaning up test data).
  if (isAdmin(req)) {
    leads.splice(idx, 1);
    await setValue(LEADS_KEY, leads);
    return NextResponse.json({ deleted: true });
  }

  // A partner can withdraw their own lead, only while it's still New.
  const partnerCode = String(searchParams.get("code") || "").toUpperCase();
  if (!partnerCode || partnerCode !== lead.partnerCode) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (lead.status !== "New") {
    return NextResponse.json(
      { error: "This lead is already being worked on and can no longer be withdrawn." },
      { status: 409 }
    );
  }
  leads.splice(idx, 1);
  await setValue(LEADS_KEY, leads);
  return NextResponse.json({ deleted: true });
}

