"use client";

import { useState, useEffect, useCallback, useMemo } from "react";

const STATUS_STEPS = ["New", "Contacted", "Booking In Progress", "Checked In"];
const NOT_INTERESTED = "Not Interested";
const BUDGET_OPTIONS = ["Budget-friendly", "Mid-range", "Premium", "Not sure yet"];
const PROPERTY_OPTIONS = ["Studio", "Shared apartment", "En-suite room", "No preference"];
const POLL_MS = 8000;

function timeAgo(ts) {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function Logo() {
  return (
    <div>
      <div className="font-display text-3xl">
        Nesta <span className="text-gold">Student</span>
      </div>
      <div className="text-[11px] uppercase tracking-[0.22em] mt-1 text-white/60">
        Comfort You Can Trust
      </div>
      <div className="h-[2px] w-14 mt-2 bg-gradient-to-r from-gold to-transparent" />
    </div>
  );
}

function ProgressTrack({ status }) {
  if (status === NOT_INTERESTED) {
    return <div className="text-xs text-negative">Marked not interested</div>;
  }
  const idx = Math.max(0, STATUS_STEPS.indexOf(status));
  const pct = (idx / (STATUS_STEPS.length - 1)) * 100;
  return (
    <div>
      <div className="h-1.5 rounded-full w-full overflow-hidden bg-[#ECE7D6]">
        <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex justify-between mt-1.5">
        {STATUS_STEPS.map((s, i) => (
          <span key={s} className={"text-[10px] font-medium " + (i <= idx ? "text-golddeep" : "text-inkfaint")}>
            {s}
          </span>
        ))}
      </div>
    </div>
  );
}

const inputCls = "w-full rounded-lg px-3 py-2.5 text-sm";
const emptyForm = {
  counsellorName: "", studentName: "", contact: "", course: "", destinationCity: "",
  intake: "", budgetRange: BUDGET_OPTIONS[3], propertyType: PROPERTY_OPTIONS[3], notes: "",
};

export default function PartnerPage() {
  const [partners, setPartners] = useState(null);
  const [code, setCode] = useState("");
  const [activeCode, setActiveCode] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("submit");
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [leads, setLeads] = useState([]);
  const [syncedAt, setSyncedAt] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    fetch("/api/partners").then((r) => r.json()).then(setPartners).catch(() => setPartners({}));
  }, []);

  const syncLeads = useCallback(async (partnerCode) => {
    try {
      const res = await fetch(`/api/leads?code=${encodeURIComponent(partnerCode)}`);
      const data = await res.json();
      setLeads(Array.isArray(data) ? data : []);
      setSyncedAt(Date.now());
    } catch (e) {
      /* leave previous state on transient network errors */
    }
  }, []);

  useEffect(() => {
    if (!activeCode) return;
    syncLeads(activeCode);
    const id = setInterval(() => syncLeads(activeCode), POLL_MS);
    return () => clearInterval(id);
  }, [activeCode, syncLeads]);

  const enter = (e) => {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return setError("Enter your referral code to continue.");
    if (!partners || !partners[trimmed]) return setError("We don't recognize that code. Check with your Nesta contact.");
    setActiveCode(trimmed);
  };

  const canSubmit = form.counsellorName.trim() && form.studentName.trim() && form.contact.trim() && form.course.trim() && form.destinationCity.trim() && form.intake.trim();

  const submit = async (e) => {
    e.preventDefault();
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, partnerCode: activeCode }),
      });
      if (!res.ok) throw new Error("failed");
      setForm({ ...emptyForm, counsellorName: form.counsellorName });
      setJustSubmitted(true);
      setTab("mine");
      syncLeads(activeCode);
      setTimeout(() => setJustSubmitted(false), 4000);
    } catch (e) {
      setError("Couldn't submit right now — please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const partnerName = activeCode && partners ? partners[activeCode]?.name : "";

  const startEdit = (lead) => {
    setActionError("");
    setEditingId(lead.id);
    setEditForm({
      counsellorName: lead.counsellorName, studentName: lead.studentName, contact: lead.contact,
      course: lead.course, destinationCity: lead.destinationCity, intake: lead.intake,
      budgetRange: lead.budgetRange, propertyType: lead.propertyType, notes: lead.notes,
    });
  };
  const cancelEdit = () => { setEditingId(null); setEditForm(null); setActionError(""); };

  const saveEdit = async (id) => {
    setActionError("");
    try {
      const res = await fetch(`/api/leads/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...editForm, partnerCode: activeCode }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Couldn't save changes.");
      }
      setEditingId(null);
      setEditForm(null);
      syncLeads(activeCode);
    } catch (e) {
      setActionError(e.message);
    }
  };

  const withdrawLead = async (id) => {
    if (!window.confirm("Withdraw this lead? This can't be undone.")) return;
    setActionError("");
    try {
      const res = await fetch(`/api/leads/${id}?code=${encodeURIComponent(activeCode)}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Couldn't withdraw this lead.");
      }
      syncLeads(activeCode);
    } catch (e) {
      setActionError(e.message);
    }
  };

  if (!activeCode) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="w-full max-w-sm">
          <div className="text-center mb-6"><Logo /></div>
          <form onSubmit={enter} className="stub p-6 mt-2">
            <label className="block">
              <span className="text-sm font-medium">Your referral code <span className="text-golddeep">*</span></span>
              <input
                className={inputCls + " font-mono uppercase mt-1.5"}
                placeholder="E.G. GLOBALEDU-4821"
                value={code}
                onChange={(e) => { setCode(e.target.value); setError(""); }}
                autoFocus
              />
              <span className="text-xs text-inkfaint mt-1 block">Given to your consultancy when Nesta onboarded you.</span>
            </label>
            {error && <p className="text-xs mt-2 text-negative">{error}</p>}
            <button type="submit" className="w-full rounded-lg py-2.5 text-sm font-semibold mt-5 bg-gold text-ink hover:bg-golddeep transition-colors">
              Enter portal
            </button>
          </form>
          <p className="text-center text-xs mt-6 text-white/50">
            Any counsellor at your consultancy can use this code to submit and track leads.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen px-4 py-8 max-w-3xl mx-auto">
      <div className="flex items-start justify-between mb-6">
        <Logo />
        {syncedAt && <span className="text-xs text-white/50">Synced {timeAgo(syncedAt)}</span>}
      </div>

      <div className="stub p-5 flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <div className="text-xs uppercase tracking-wide text-inkfaint">Consultancy</div>
          <div className="font-display text-xl">{partnerName}</div>
        </div>
        <div className="font-mono text-sm px-2.5 py-1 rounded-md bg-goldtint text-golddeep">{activeCode}</div>
      </div>

      <div className="flex gap-2 mb-6">
        <button onClick={() => setTab("submit")} className={"px-4 py-2 rounded-lg text-sm font-medium " + (tab === "submit" ? "bg-gold text-ink font-semibold" : "border border-white/20 text-white")}>
          Submit new lead
        </button>
        <button onClick={() => setTab("mine")} className={"px-4 py-2 rounded-lg text-sm font-medium " + (tab === "mine" ? "bg-gold text-ink font-semibold" : "border border-white/20 text-white")}>
          Our leads ({leads.length})
        </button>
      </div>

      {tab === "submit" && (
        <form onSubmit={submit} className="stub p-6 space-y-4">
          {justSubmitted && <div className="rounded-lg px-3 py-2 text-sm bg-goldtint text-golddeep">Lead submitted — the Nesta team can see it now.</div>}
          {error && <div className="text-xs text-negative">{error}</div>}
          <label className="block">
            <span className="text-sm font-medium">Your name (counsellor) *</span>
            <input className={inputCls + " mt-1.5"} value={form.counsellorName} onChange={(e) => setForm({ ...form, counsellorName: e.target.value })} placeholder="e.g. Priya Nair" />
          </label>
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-sm font-medium">Student name *</span>
              <input className={inputCls + " mt-1.5"} value={form.studentName} onChange={(e) => setForm({ ...form, studentName: e.target.value })} placeholder="Full name" />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Contact (phone or email) *</span>
              <input className={inputCls + " mt-1.5"} value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} placeholder="+91 or email" />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Course *</span>
              <input className={inputCls + " mt-1.5"} value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })} placeholder="MSc Data Science" />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Destination city *</span>
              <input className={inputCls + " mt-1.5"} value={form.destinationCity} onChange={(e) => setForm({ ...form, destinationCity: e.target.value })} placeholder="Manchester, UK" />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Intake *</span>
              <input className={inputCls + " mt-1.5"} value={form.intake} onChange={(e) => setForm({ ...form, intake: e.target.value })} placeholder="Sept 2026" />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Budget range</span>
              <select className={inputCls + " mt-1.5"} value={form.budgetRange} onChange={(e) => setForm({ ...form, budgetRange: e.target.value })}>
                {BUDGET_OPTIONS.map((o) => <option key={o}>{o}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium">Preferred property type</span>
              <select className={inputCls + " mt-1.5"} value={form.propertyType} onChange={(e) => setForm({ ...form, propertyType: e.target.value })}>
                {PROPERTY_OPTIONS.map((o) => <option key={o}>{o}</option>)}
              </select>
            </label>
          </div>
          <label className="block">
            <span className="text-sm font-medium">Notes for the Nesta team</span>
            <textarea className={inputCls + " mt-1.5"} rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="e.g. prefers female-only flat, has a pet, needs early move-in" />
          </label>
          <button type="submit" disabled={!canSubmit || submitting} className="w-full rounded-lg py-2.5 text-sm font-semibold bg-gold text-ink hover:bg-golddeep disabled:opacity-50 transition-colors">
            {submitting ? "Submitting..." : "Submit lead"}
          </button>
        </form>
      )}

      {tab === "mine" && (
        <div className="space-y-3">
          {actionError && <div className="stub p-3 text-sm text-negative">{actionError}</div>}
          {leads.length === 0 && (
            <div className="stub p-10 text-center">
              <p className="text-sm text-inksoft">No leads submitted yet.</p>
              <p className="text-xs mt-1 text-inkfaint">Leads any counsellor submits will show up here with live status.</p>
            </div>
          )}
          {[...leads].sort((a, b) => b.createdAt - a.createdAt).map((l) => {
            const isEditing = editingId === l.id;
            const canModify = l.status === "New";
            if (isEditing) {
              return (
                <div key={l.id} className="stub p-5 space-y-3">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className="text-xs font-medium text-inksoft">Counsellor</span>
                      <input className={inputCls + " mt-1"} value={editForm.counsellorName} onChange={(e) => setEditForm({ ...editForm, counsellorName: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-inksoft">Student name</span>
                      <input className={inputCls + " mt-1"} value={editForm.studentName} onChange={(e) => setEditForm({ ...editForm, studentName: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-inksoft">Contact</span>
                      <input className={inputCls + " mt-1"} value={editForm.contact} onChange={(e) => setEditForm({ ...editForm, contact: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-inksoft">Course</span>
                      <input className={inputCls + " mt-1"} value={editForm.course} onChange={(e) => setEditForm({ ...editForm, course: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-inksoft">Destination city</span>
                      <input className={inputCls + " mt-1"} value={editForm.destinationCity} onChange={(e) => setEditForm({ ...editForm, destinationCity: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-inksoft">Intake</span>
                      <input className={inputCls + " mt-1"} value={editForm.intake} onChange={(e) => setEditForm({ ...editForm, intake: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-inksoft">Budget range</span>
                      <select className={inputCls + " mt-1"} value={editForm.budgetRange} onChange={(e) => setEditForm({ ...editForm, budgetRange: e.target.value })}>
                        {BUDGET_OPTIONS.map((o) => <option key={o}>{o}</option>)}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-inksoft">Property preference</span>
                      <select className={inputCls + " mt-1"} value={editForm.propertyType} onChange={(e) => setEditForm({ ...editForm, propertyType: e.target.value })}>
                        {PROPERTY_OPTIONS.map((o) => <option key={o}>{o}</option>)}
                      </select>
                    </label>
                  </div>
                  <label className="block">
                    <span className="text-xs font-medium text-inksoft">Notes</span>
                    <textarea className={inputCls + " mt-1"} rows={2} value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />
                  </label>
                  <div className="flex gap-2">
                    <button onClick={() => saveEdit(l.id)} className="rounded-lg py-2 px-4 text-sm font-semibold bg-gold text-ink hover:bg-golddeep">Save changes</button>
                    <button onClick={cancelEdit} className="rounded-lg py-2 px-4 text-sm border border-line">Cancel</button>
                  </div>
                </div>
              );
            }
            return (
              <div key={l.id} className="stub p-5">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <div className="font-display text-lg">{l.studentName}</div>
                    <div className="text-sm text-inksoft mt-0.5">{l.course} · {l.destinationCity} · {l.intake}</div>
                    <div className="text-xs text-inkfaint mt-1">Submitted by {l.counsellorName}</div>
                  </div>
                  <span className={"text-xs font-medium px-2.5 py-1 rounded-full whitespace-nowrap " + (l.status === NOT_INTERESTED ? "bg-negativetint text-negative" : "bg-goldtint text-golddeep")}>
                    {l.status}
                  </span>
                </div>
                <div className="mt-4"><ProgressTrack status={l.status} /></div>
                <div className="flex items-center justify-between mt-3">
                  <div className="text-xs text-inkfaint">Submitted {timeAgo(l.createdAt)}</div>
                  {canModify ? (
                    <div className="flex gap-3">
                      <button onClick={() => startEdit(l)} className="text-xs font-medium text-golddeep">Edit</button>
                      <button onClick={() => withdrawLead(l.id)} className="text-xs font-medium text-negative">Withdraw</button>
                    </div>
                  ) : (
                    <div className="text-xs text-inkfaint">Locked (already in progress)</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
