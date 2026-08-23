import { NextResponse } from "next/server";
import { getValue, setValue } from "@/lib/store";

const LEADS_KEY = "nesta:leads";

export async function PATCH(req, { params }) {
  const passcode = req.headers.get("x-admin-passcode");
  if (!process.env.ADMIN_PASSCODE || passcode !== process.env.ADMIN_PASSCODE) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const { id } = params;
  const patch = await req.json().catch(() => ({}));
  const leads = await getValue(LEADS_KEY, []);
  const idx = leads.findIndex((l) => l.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Lead not found." }, { status: 404 });
  }
  leads[idx] = { ...leads[idx], ...patch };
  await setValue(LEADS_KEY, leads);
  return NextResponse.json(leads[idx]);
}
