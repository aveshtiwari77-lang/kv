import { NextResponse } from "next/server";
import { getValue, setValue } from "@/lib/store";
import { verifyPassword } from "@/lib/hash";

const LEADS_KEY = "nesta:leads";
const PARTNERS_KEY = "nesta:partners";

// Fields a counsellor may edit on their own lead. Status, internal notes,
// and the lock flag are deliberately excluded — those belong to Nesta and
// the Partner Admin respectively.
const PARTNER_EDITABLE_FIELDS = [
  "counsellorName", "studentName", "contact", "course",
  "destinationCity", "intake", "budgetRange", "propertyType", "notes",
];

function isAdmin(req) {
  const passcode = req.headers.get("x-admin-passcode");
  return Boolean(process.env.ADMIN_PASSCODE) && passcode === process.env.ADMIN_PASSCODE;
}

async function isPartnerAdmin(partnerCode, password) {
  if (!password) return false;
  const partners = await getValue(PARTNERS_KEY, {});
  const partner = partners[partnerCode];
  return Boolean(partner && verifyPassword(password, partner.adminPasswordHash));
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
    const updated = { ...lead, ...body };
    if (body.status && body.status !== lead.status) {
      updated.statusHistory = [...(lead.statusHistory || []), { status: body.status, changedAt: Date.now() }];
    }
    leads[idx] = updated;
    await setValue(LEADS_KEY, leads);
    return NextResponse.json(leads[idx]);
  }

  // A Partner Admin's power here is scoped to just the lock flag — status
  // and content stay in Nesta's and the counsellor's hands respectively.
  if (body.action === "toggleLock") {
    const ok = await isPartnerAdmin(lead.partnerCode, body.partnerAdminPassword);
    if (!ok) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    leads[idx] = { ...lead, locked: Boolean(body.locked) };
    await setValue(LEADS_KEY, leads);
    return NextResponse.json(leads[idx]);
  }

  // Otherwise, this must be the counsellor who submitted this exact lead —
  // verified by referral code AND by name — editing while it's still New
  // and not locked by their Partner Admin.
  const partnerCode = String(body.partnerCode || "").toUpperCase();
  const requestingCounsellor = String(body.requestingCounsellor || "").trim().toLowerCase();
  if (!partnerCode || partnerCode !== lead.partnerCode) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (!requestingCounsellor || requestingCounsellor !== String(lead.counsellorName || "").trim().toLowerCase()) {
    return NextResponse.json({ error: "You can only edit leads you submitted yourself." }, { status: 403 });
  }
  if (lead.locked) {
    return NextResponse.json({ error: "This lead has been locked by your Partner Admin." }, { status: 409 });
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

  // A counsellor can withdraw only their own lead, only while it's still
  // New and not locked.
  const partnerCode = String(searchParams.get("code") || "").toUpperCase();
  const requestingCounsellor = String(searchParams.get("counsellor") || "").trim().toLowerCase();
  if (!partnerCode || partnerCode !== lead.partnerCode) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (!requestingCounsellor || requestingCounsellor !== String(lead.counsellorName || "").trim().toLowerCase()) {
    return NextResponse.json({ error: "You can only withdraw leads you submitted yourself." }, { status: 403 });
  }
  if (lead.locked) {
    return NextResponse.json({ error: "This lead has been locked by your Partner Admin." }, { status: 409 });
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
