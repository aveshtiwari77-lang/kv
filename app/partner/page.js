"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar, PieChart, Pie, Cell,
} from "recharts";
import {
  monthToDateLeads, weekToDateLeads, conversionRate, funnelCounts, avgConversionDays,
  trendByDay, leaderboardByCounsellor, breakdownBy, sumByCounsellor,
  totalCommission, avgCommissionPerBooking, dayOfWeekBreakdown, isStale,
  projectedPipelineValue, CHART_COLORS,
} from "@/lib/analytics";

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
function fullDate(ts) {
  return new Date(ts).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
function counsellorKey(code) {
  return `nesta-counsellor-${code}`;
}
const inputCls = "w-full rounded-lg px-3 py-2.5 text-sm";

function Logo({ subtitle }) {
  return (
    <div>
      <div className="font-display text-3xl">
        Nesta <span className="text-gold">Student</span>
      </div>
      <div className="text-[11px] uppercase tracking-[0.22em] mt-1 text-white/60">
        {subtitle || "Comfort You Can Trust"}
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
          <span key={s} className={"text-[10px] font-medium " + (i <= idx ? "text-golddeep" : "text-inkfaint")}>{s}</span>
        ))}
      </div>
    </div>
  );
}

function Timeline({ history }) {
  if (!history || history.length === 0) return null;
  return (
    <div className="space-y-2">
      {history.map((h, i) => (
        <div key={i} className="flex items-start gap-3 text-sm">
          <div className="w-1.5 h-1.5 rounded-full bg-gold mt-1.5 shrink-0" />
          <div><span className="font-medium">{h.status}</span><span className="text-inkfaint"> — {fullDate(h.changedAt)}</span></div>
        </div>
      ))}
    </div>
  );
}

function CommentsThread({ lead, activeCode, counsellorName, onPosted }) {
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);
  const comments = lead.comments || [];
  const post = async () => {
    if (!text.trim() || posting) return;
    setPosting(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/comments`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, partnerCode: activeCode, authorName: counsellorName || lead.partnerName }),
      });
      if (res.ok) { setText(""); onPosted(); }
    } finally { setPosting(false); }
  };
  return (
    <div>
      <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
        {comments.length === 0 && <p className="text-xs text-inkfaint">No messages yet — ask a question here if you need an update.</p>}
        {comments.map((c) => (
          <div key={c.id} className={"text-sm rounded-lg p-2.5 " + (c.author === "Nesta Team" ? "bg-goldtint" : "bg-[#F1F0EC]")}>
            <div className="flex justify-between items-baseline gap-2">
              <span className="font-medium text-xs">{c.author}</span>
              <span className="text-[10px] text-inkfaint">{timeAgo(c.createdAt)}</span>
            </div>
            <div className="mt-0.5">{c.text}</div>
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-3">
        <input className="flex-1 rounded-lg px-3 py-2 text-sm" placeholder="Ask a question or leave an update..." value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && post()} />
        <button onClick={post} disabled={posting || !text.trim()} className="rounded-lg px-3 text-sm font-medium bg-gold text-ink disabled:opacity-50">Send</button>
      </div>
    </div>
  );
}

function counsellorBadge(entry, rank) {
  if (rank === 0 && entry.total >= 2) return "🏆 Top performer";
  if (entry.total >= 3 && entry.rate >= 50) return "⭐ High converter";
  return null;
}

const emptyForm = {
  counsellorName: "", studentName: "", contact: "", course: "", destinationCity: "",
  intake: "", budgetRange: BUDGET_OPTIONS[3], propertyType: PROPERTY_OPTIONS[3], notes: "",
};

export default function PartnerPage() {
  const [partners, setPartners] = useState(null);
  const [code, setCode] = useState("");
  const [activeCode, setActiveCode] = useState(null);
  const [error, setError] = useState("");
  const [role, setRole] = useState(null); // null | "counsellor" | "partnerAdmin"
  const [adminScreen, setAdminScreen] = useState(null); // "claim" | "login"
  const [adminPasswordInput, setAdminPasswordInput] = useState("");
  const [adminPassword, setAdminPassword] = useState(""); // held in memory only once logged in
  const [adminError, setAdminError] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);

  const [tab, setTab] = useState("submit");
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [leads, setLeads] = useState([]);
  const [syncedAt, setSyncedAt] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [actionError, setActionError] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [myLeadsOnly, setMyLeadsOnly] = useState(false);
  const [savedCounsellor, setSavedCounsellor] = useState("");

  useEffect(() => {
    fetch("/api/partners").then((r) => r.json()).then(setPartners).catch(() => setPartners({}));
  }, []);

  const syncLeads = useCallback(async (partnerCode) => {
    try {
      const res = await fetch(`/api/leads?code=${encodeURIComponent(partnerCode)}`);
      const data = await res.json();
      setLeads(Array.isArray(data) ? data : []);
      setSyncedAt(Date.now());
    } catch (e) {}
  }, []);

  useEffect(() => {
    if (!activeCode || !role) return;
    syncLeads(activeCode);
    const id = setInterval(() => syncLeads(activeCode), POLL_MS);
    return () => clearInterval(id);
  }, [activeCode, role, syncLeads]);

  // Periodically refresh partner info too (so lock changes reflect live).
  useEffect(() => {
    if (!activeCode) return;
    const id = setInterval(() => {
      fetch("/api/partners").then((r) => r.json()).then(setPartners).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(id);
  }, [activeCode]);

  useEffect(() => {
    if (!activeCode) return;
    try {
      const stored = window.localStorage.getItem(counsellorKey(activeCode));
      if (stored) {
        setSavedCounsellor(stored);
        setForm((f) => ({ ...f, counsellorName: f.counsellorName || stored }));
        setMyLeadsOnly(true);
      }
    } catch (e) {}
  }, [activeCode]);

  const rememberCounsellor = (name) => {
    if (!activeCode || !name.trim()) return;
    try {
      window.localStorage.setItem(counsellorKey(activeCode), name.trim());
      setSavedCounsellor(name.trim());
    } catch (e) {}
  };
  const switchCounsellor = () => {
    try { window.localStorage.removeItem(counsellorKey(activeCode)); } catch (e) {}
    setSavedCounsellor("");
    setForm((f) => ({ ...f, counsellorName: "" }));
  };

  const enter = (e) => {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return setError("Enter your referral code to continue.");
    if (!partners || !partners[trimmed]) return setError("We don't recognize that code. Check with your Nesta contact.");
    setActiveCode(trimmed);
  };

  const partnerInfo = activeCode && partners ? partners[activeCode] : null;
  const partnerName = partnerInfo?.name || "";
  const isLockedCounsellor = savedCounsellor && (partnerInfo?.lockedCounsellors || []).some((n) => n.toLowerCase() === savedCounsellor.toLowerCase());

  const startPartnerAdmin = () => {
    setAdminError("");
    setAdminPasswordInput("");
    setAdminScreen(partnerInfo?.hasAdminPassword ? "login" : "claim");
  };

  const submitAdminAuth = async (e) => {
    e.preventDefault();
    setAdminBusy(true);
    setAdminError("");
    try {
      const res = await fetch(`/api/partners/${activeCode}/admin`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: adminScreen, password: adminPasswordInput }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong.");
      setAdminPassword(adminPasswordInput);
      setRole("partnerAdmin");
      setAdminScreen(null);
      fetch("/api/partners").then((r) => r.json()).then(setPartners).catch(() => {});
    } catch (err) {
      setAdminError(err.message);
    } finally {
      setAdminBusy(false);
    }
  };

  const toggleCounsellorLock = async (counsellorName, locked) => {
    const res = await fetch(`/api/partners/${activeCode}/admin`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggleCounsellorLock", password: adminPassword, counsellorName, locked }),
    });
    if (res.ok) fetch("/api/partners").then((r) => r.json()).then(setPartners).catch(() => {});
  };

  const toggleLeadLock = async (id, locked) => {
    await fetch(`/api/leads/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggleLock", partnerAdminPassword: adminPassword, locked }),
    });
    syncLeads(activeCode);
  };

  const canSubmit = !isLockedCounsellor && form.counsellorName.trim() && form.studentName.trim() && form.contact.trim() && form.course.trim() && form.destinationCity.trim() && form.intake.trim();

  const submit = async (e) => {
    e.preventDefault();
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, partnerCode: activeCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't submit right now — please try again.");
      rememberCounsellor(form.counsellorName);
      setForm({ ...emptyForm, counsellorName: form.counsellorName });
      setJustSubmitted(true);
      setTab("mine");
      syncLeads(activeCode);
      setTimeout(() => setJustSubmitted(false), 4000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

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
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...editForm, partnerCode: activeCode, requestingCounsellor: savedCounsellor }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || "Couldn't save changes."); }
      setEditingId(null); setEditForm(null);
      syncLeads(activeCode);
    } catch (e) { setActionError(e.message); }
  };

  const withdrawLead = async (id) => {
    if (!window.confirm("Withdraw this lead? This can't be undone.")) return;
    setActionError("");
    try {
      const res = await fetch(`/api/leads/${id}?code=${encodeURIComponent(activeCode)}&counsellor=${encodeURIComponent(savedCounsellor)}`, { method: "DELETE" });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || "Couldn't withdraw this lead."); }
      syncLeads(activeCode);
    } catch (e) { setActionError(e.message); }
  };

  const visibleLeads = useMemo(() => {
    const sorted = [...leads].sort((a, b) => b.createdAt - a.createdAt);
    if (myLeadsOnly && savedCounsellor) return sorted.filter((l) => l.counsellorName?.toLowerCase() === savedCounsellor.toLowerCase());
    return sorted;
  }, [leads, myLeadsOnly, savedCounsellor]);

  const analyticsLeads = savedCounsellor && myLeadsOnly && role === "counsellor"
    ? leads.filter((l) => l.counsellorName?.toLowerCase() === savedCounsellor.toLowerCase())
    : leads;
  const mtd = monthToDateLeads(analyticsLeads);
  const wtd = weekToDateLeads(analyticsLeads);
  const convRate = conversionRate(analyticsLeads);
  const avgDays = avgConversionDays(analyticsLeads);
  const funnel = funnelCounts(analyticsLeads);
  const trend = trendByDay(analyticsLeads, 30);
  const counsellorBoard = leaderboardByCounsellor(leads);
  const destinationBreakdown = breakdownBy(analyticsLeads, "destinationCity");
  const budgetBreakdown = breakdownBy(analyticsLeads, "budgetRange");
  const leadsByCounsellorPie = breakdownBy(analyticsLeads, "counsellorName");
  const bookingsByCounsellorPie = breakdownBy(analyticsLeads.filter((l) => l.status === "Checked In"), "counsellorName");
  const commissionByCounsellorPie = sumByCounsellor(analyticsLeads, (l) => (l.status === "Checked In" ? l.commissionAmount : 0));
  const totalComm = totalCommission(analyticsLeads);
  const avgComm = avgCommissionPerBooking(analyticsLeads);
  const dayOfWeekPie = dayOfWeekBreakdown(analyticsLeads);
  const pipelineValue = projectedPipelineValue(analyticsLeads);

  // ---------- Screen: code entry ----------
  if (!activeCode) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="w-full max-w-sm">
          <div className="text-center mb-6"><Logo /></div>
          <form onSubmit={enter} className="stub p-6 mt-2">
            <label className="block">
              <span className="text-sm font-medium">Your referral code <span className="text-golddeep">*</span></span>
              <input className={inputCls + " font-mono uppercase mt-1.5"} placeholder="E.G. GLOBALEDU-4821" value={code} onChange={(e) => { setCode(e.target.value); setError(""); }} autoFocus />
              <span className="text-xs text-inkfaint mt-1 block">Given to your consultancy when Nesta onboarded you.</span>
            </label>
            {error && <p className="text-xs mt-2 text-negative">{error}</p>}
            <button type="submit" className="w-full rounded-lg py-2.5 text-sm font-semibold mt-5 bg-gold text-ink hover:bg-golddeep transition-colors">Enter portal</button>
          </form>
          <p className="text-center text-xs mt-6 text-white/50">Any counsellor at your consultancy can use this code to submit and track leads.</p>
        </div>
      </div>
    );
  }

  // ---------- Screen: role select ----------
  if (!role) {
    if (adminScreen) {
      return (
        <div className="min-h-screen flex items-center justify-center px-4">
          <div className="w-full max-w-sm">
            <div className="text-center mb-6"><Logo subtitle="Partner Admin" /></div>
            <form onSubmit={submitAdminAuth} className="stub p-6">
              <div className="font-display text-lg mb-1">{adminScreen === "claim" ? "Set up Partner Admin access" : "Partner Admin login"}</div>
              <p className="text-xs text-inkfaint mb-4">
                {adminScreen === "claim"
                  ? "You're the first to set this up for " + partnerName + ". Choose a password only your consultancy's manager should know."
                  : "Enter the Partner Admin password for " + partnerName + "."}
              </p>
              <label className="block">
                <span className="text-sm font-medium">Password</span>
                <input type="password" className={inputCls + " mt-1.5"} value={adminPasswordInput} onChange={(e) => setAdminPasswordInput(e.target.value)} autoFocus />
              </label>
              {adminError && <p className="text-xs mt-2 text-negative">{adminError}</p>}
              <button type="submit" disabled={adminBusy} className="w-full rounded-lg py-2.5 text-sm font-semibold mt-5 bg-gold text-ink hover:bg-golddeep disabled:opacity-50">
                {adminBusy ? "Please wait..." : adminScreen === "claim" ? "Set password & continue" : "Log in"}
              </button>
              <button type="button" onClick={() => setAdminScreen(null)} className="w-full text-xs mt-3 text-inkfaint">Back</button>
            </form>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="w-full max-w-sm">
          <div className="text-center mb-6"><Logo /></div>
          <div className="stub p-6 space-y-3">
            <div className="text-center mb-2">
              <div className="text-xs uppercase tracking-wide text-inkfaint">Consultancy</div>
              <div className="font-display text-xl">{partnerName}</div>
            </div>
            <button onClick={() => setRole("counsellor")} className="w-full rounded-lg py-3 text-sm font-semibold bg-gold text-ink hover:bg-golddeep">
              Continue as a counsellor
            </button>
            <button onClick={startPartnerAdmin} className="w-full rounded-lg py-3 text-sm font-medium border border-line">
              Partner Admin {partnerInfo?.hasAdminPassword ? "login" : "— set up access"}
            </button>
          </div>
          <p className="text-center text-xs mt-6 text-white/50">Partner Admin is for your consultancy's manager only — it can view everyone's leads and lock access.</p>
        </div>
      </div>
    );
  }

  const isPartnerAdmin = role === "partnerAdmin";

  return (
    <div className="min-h-screen px-4 py-8 max-w-3xl mx-auto">
      <div className="flex items-start justify-between mb-6">
        <Logo subtitle={isPartnerAdmin ? "Partner Admin" : "Comfort You Can Trust"} />
        {syncedAt && <span className="text-xs text-white/50">Synced {timeAgo(syncedAt)}</span>}
      </div>

      <div className="stub p-5 flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <div className="text-xs uppercase tracking-wide text-inkfaint">Consultancy</div>
          <div className="font-display text-xl">{partnerName}</div>
          {isPartnerAdmin ? (
            <div className="text-xs text-golddeep font-medium mt-1">Partner Admin view — everyone's leads, editable by them only</div>
          ) : savedCounsellor ? (
            <div className="text-xs text-inkfaint mt-1">
              Signed in as <span className="font-medium text-ink">{savedCounsellor}</span> · <button onClick={switchCounsellor} className="text-golddeep underline">not you?</button>
            </div>
          ) : null}
        </div>
        <div className="font-mono text-sm px-2.5 py-1 rounded-md bg-goldtint text-golddeep">{activeCode}</div>
      </div>

      {!isPartnerAdmin && isLockedCounsellor && (
        <div className="stub p-4 mb-6 border-negative text-sm text-negative">
          Your Partner Admin has locked your access. You can still view leads, but can't submit, edit, or withdraw anything.
        </div>
      )}

      <div className="flex gap-2 mb-6 flex-wrap">
        <button onClick={() => setTab("submit")} className={"px-4 py-2 rounded-lg text-sm font-medium " + (tab === "submit" ? "bg-gold text-ink font-semibold" : "border border-white/20 text-white")}>Submit new lead</button>
        <button onClick={() => setTab("mine")} className={"px-4 py-2 rounded-lg text-sm font-medium " + (tab === "mine" ? "bg-gold text-ink font-semibold" : "border border-white/20 text-white")}>{isPartnerAdmin ? "All leads" : "Our leads"} ({leads.length})</button>
        <button onClick={() => setTab("analytics")} className={"px-4 py-2 rounded-lg text-sm font-medium " + (tab === "analytics" ? "bg-gold text-ink font-semibold" : "border border-white/20 text-white")}>Analytics</button>
        {isPartnerAdmin && (
          <button onClick={() => setTab("counsellors")} className={"px-4 py-2 rounded-lg text-sm font-medium " + (tab === "counsellors" ? "bg-gold text-ink font-semibold" : "border border-white/20 text-white")}>Counsellors</button>
        )}
      </div>

      {tab === "submit" && (
        <form onSubmit={submit} className="stub p-6 space-y-4">
          {justSubmitted && <div className="rounded-lg px-3 py-2 text-sm bg-goldtint text-golddeep">Lead submitted — the Nesta team can see it now.</div>}
          {error && <div className="text-xs text-negative">{error}</div>}
          <label className="block">
            <span className="text-sm font-medium">Your name (counsellor) *</span>
            <input className={inputCls + " mt-1.5"} value={form.counsellorName} onChange={(e) => setForm({ ...form, counsellorName: e.target.value })} placeholder="e.g. Priya Nair" disabled={isLockedCounsellor} />
          </label>
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block"><span className="text-sm font-medium">Student name *</span><input className={inputCls + " mt-1.5"} value={form.studentName} onChange={(e) => setForm({ ...form, studentName: e.target.value })} placeholder="Full name" disabled={isLockedCounsellor} /></label>
            <label className="block"><span className="text-sm font-medium">Contact (phone or email) *</span><input className={inputCls + " mt-1.5"} value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} placeholder="+91 or email" disabled={isLockedCounsellor} /></label>
            <label className="block"><span className="text-sm font-medium">Course *</span><input className={inputCls + " mt-1.5"} value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })} placeholder="MSc Data Science" disabled={isLockedCounsellor} /></label>
            <label className="block"><span className="text-sm font-medium">Destination city *</span><input className={inputCls + " mt-1.5"} value={form.destinationCity} onChange={(e) => setForm({ ...form, destinationCity: e.target.value })} placeholder="Manchester, UK" disabled={isLockedCounsellor} /></label>
            <label className="block"><span className="text-sm font-medium">Intake *</span><input className={inputCls + " mt-1.5"} value={form.intake} onChange={(e) => setForm({ ...form, intake: e.target.value })} placeholder="Sept 2026" disabled={isLockedCounsellor} /></label>
            <label className="block"><span className="text-sm font-medium">Budget range</span>
              <select className={inputCls + " mt-1.5"} value={form.budgetRange} onChange={(e) => setForm({ ...form, budgetRange: e.target.value })} disabled={isLockedCounsellor}>
                {BUDGET_OPTIONS.map((o) => <option key={o}>{o}</option>)}
              </select>
            </label>
            <label className="block"><span className="text-sm font-medium">Preferred property type</span>
              <select className={inputCls + " mt-1.5"} value={form.propertyType} onChange={(e) => setForm({ ...form, propertyType: e.target.value })} disabled={isLockedCounsellor}>
                {PROPERTY_OPTIONS.map((o) => <option key={o}>{o}</option>)}
              </select>
            </label>
          </div>
          <label className="block"><span className="text-sm font-medium">Notes for the Nesta team</span><textarea className={inputCls + " mt-1.5"} rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="e.g. prefers female-only flat, has a pet, needs early move-in" disabled={isLockedCounsellor} /></label>
          <button type="submit" disabled={!canSubmit || submitting} className="w-full rounded-lg py-2.5 text-sm font-semibold bg-gold text-ink hover:bg-golddeep disabled:opacity-50 transition-colors">
            {submitting ? "Submitting..." : "Submit lead"}
          </button>
        </form>
      )}

      {tab === "mine" && (
        <div>
          {!isPartnerAdmin && savedCounsellor && (
            <div className="flex items-center gap-2 mb-4">
              <button onClick={() => setMyLeadsOnly(false)} className={"text-xs font-medium px-3 py-1.5 rounded-full " + (!myLeadsOnly ? "bg-gold text-ink" : "border border-white/20 text-white")}>All (view only)</button>
              <button onClick={() => setMyLeadsOnly(true)} className={"text-xs font-medium px-3 py-1.5 rounded-full " + (myLeadsOnly ? "bg-gold text-ink" : "border border-white/20 text-white")}>Just mine</button>
            </div>
          )}
          <div className="space-y-3">
            {actionError && <div className="stub p-3 text-sm text-negative">{actionError}</div>}
            {visibleLeads.length === 0 && (
              <div className="stub p-10 text-center"><p className="text-sm text-inksoft">No leads to show.</p></div>
            )}
            {visibleLeads.map((l) => {
              const isEditing = editingId === l.id;
              const isOwner = !isPartnerAdmin && savedCounsellor && l.counsellorName?.toLowerCase() === savedCounsellor.toLowerCase();
              const canModify = isOwner && l.status === "New" && !l.locked;
              const expanded = expandedId === l.id;
              if (isEditing) {
                return (
                  <div key={l.id} className="stub p-5 space-y-3">
                    <div className="grid sm:grid-cols-2 gap-3">
                      <label className="block"><span className="text-xs font-medium text-inksoft">Counsellor</span><input className={inputCls + " mt-1"} value={editForm.counsellorName} onChange={(e) => setEditForm({ ...editForm, counsellorName: e.target.value })} /></label>
                      <label className="block"><span className="text-xs font-medium text-inksoft">Student name</span><input className={inputCls + " mt-1"} value={editForm.studentName} onChange={(e) => setEditForm({ ...editForm, studentName: e.target.value })} /></label>
                      <label className="block"><span className="text-xs font-medium text-inksoft">Contact</span><input className={inputCls + " mt-1"} value={editForm.contact} onChange={(e) => setEditForm({ ...editForm, contact: e.target.value })} /></label>
                      <label className="block"><span className="text-xs font-medium text-inksoft">Course</span><input className={inputCls + " mt-1"} value={editForm.course} onChange={(e) => setEditForm({ ...editForm, course: e.target.value })} /></label>
                      <label className="block"><span className="text-xs font-medium text-inksoft">Destination city</span><input className={inputCls + " mt-1"} value={editForm.destinationCity} onChange={(e) => setEditForm({ ...editForm, destinationCity: e.target.value })} /></label>
                      <label className="block"><span className="text-xs font-medium text-inksoft">Intake</span><input className={inputCls + " mt-1"} value={editForm.intake} onChange={(e) => setEditForm({ ...editForm, intake: e.target.value })} /></label>
                      <label className="block"><span className="text-xs font-medium text-inksoft">Budget range</span>
                        <select className={inputCls + " mt-1"} value={editForm.budgetRange} onChange={(e) => setEditForm({ ...editForm, budgetRange: e.target.value })}>{BUDGET_OPTIONS.map((o) => <option key={o}>{o}</option>)}</select>
                      </label>
                      <label className="block"><span className="text-xs font-medium text-inksoft">Property preference</span>
                        <select className={inputCls + " mt-1"} value={editForm.propertyType} onChange={(e) => setEditForm({ ...editForm, propertyType: e.target.value })}>{PROPERTY_OPTIONS.map((o) => <option key={o}>{o}</option>)}</select>
                      </label>
                    </div>
                    <label className="block"><span className="text-xs font-medium text-inksoft">Notes</span><textarea className={inputCls + " mt-1"} rows={2} value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} /></label>
                    <div className="flex gap-2">
                      <button onClick={() => saveEdit(l.id)} className="rounded-lg py-2 px-4 text-sm font-semibold bg-gold text-ink hover:bg-golddeep">Save changes</button>
                      <button onClick={cancelEdit} className="rounded-lg py-2 px-4 text-sm border border-line">Cancel</button>
                    </div>
                  </div>
                );
              }
              return (
                <div key={l.id} className="stub p-5">
                  <div className="flex items-start justify-between gap-3 flex-wrap cursor-pointer" onClick={() => setExpandedId(expanded ? null : l.id)}>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display text-lg">{l.studentName}</span>
                        {l.locked && <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-negativetint text-negative">LOCKED</span>}
                        {isStale(l) && <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-negativetint text-negative">NEEDS ATTENTION</span>}
                      </div>
                      <div className="text-sm text-inksoft mt-0.5">{l.course} · {l.destinationCity} · {l.intake}</div>
                      <div className="text-xs text-inkfaint mt-1">Submitted by {l.counsellorName}</div>
                    </div>
                    <span className={"text-xs font-medium px-2.5 py-1 rounded-full whitespace-nowrap " + (l.status === NOT_INTERESTED ? "bg-negativetint text-negative" : "bg-goldtint text-golddeep")}>{l.status}</span>
                  </div>
                  <div className="mt-4"><ProgressTrack status={l.status} /></div>
                  {l.status === "Checked In" && typeof l.commissionAmount === "number" && (
                    <div className="mt-3 text-sm text-golddeep font-medium">Commission: ₹{l.commissionAmount.toLocaleString("en-IN")}</div>
                  )}
                  <div className="flex items-center justify-between mt-3">
                    <div className="text-xs text-inkfaint">Submitted {timeAgo(l.createdAt)} · {expanded ? "hide" : "view"} details</div>
                    {canModify ? (
                      <div className="flex gap-3" onClick={(e) => e.stopPropagation()}>
                        <button onClick={() => startEdit(l)} className="text-xs font-medium text-golddeep">Edit</button>
                        <button onClick={() => withdrawLead(l.id)} className="text-xs font-medium text-negative">Withdraw</button>
                      </div>
                    ) : isOwner && l.status === "New" && l.locked ? (
                      <div className="text-xs text-negative">Locked by Partner Admin</div>
                    ) : isOwner ? (
                      <div className="text-xs text-inkfaint">Already in progress</div>
                    ) : (
                      <div className="text-xs text-inkfaint">View only</div>
                    )}
                  </div>

                  {expanded && (
                    <div className="mt-5 pt-5 border-t border-line space-y-5" onClick={(e) => e.stopPropagation()}>
                      {isPartnerAdmin && (
                        <button onClick={() => toggleLeadLock(l.id, !l.locked)} className={"text-xs font-medium px-3 py-1.5 rounded-full " + (l.locked ? "bg-gold text-ink" : "border border-line")}>
                          {l.locked ? "Unlock this lead" : "Lock this lead"}
                        </button>
                      )}
                      <div>
                        <div className="text-xs font-medium uppercase tracking-wide text-inkfaint mb-2">Status history</div>
                        <Timeline history={l.statusHistory} />
                      </div>
                      <div>
                        <div className="text-xs font-medium uppercase tracking-wide text-inkfaint mb-2">Messages with Nesta</div>
                        <CommentsThread lead={l} activeCode={activeCode} counsellorName={isPartnerAdmin ? partnerName + " (Admin)" : savedCounsellor || l.counsellorName} onPosted={() => syncLeads(activeCode)} />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "analytics" && (
        <div className="space-y-5">
          {!isPartnerAdmin && savedCounsellor && (
            <div className="flex items-center gap-2">
              <button onClick={() => setMyLeadsOnly(false)} className={"text-xs font-medium px-3 py-1.5 rounded-full " + (!myLeadsOnly ? "bg-gold text-ink" : "border border-white/20 text-white")}>Whole consultancy</button>
              <button onClick={() => setMyLeadsOnly(true)} className={"text-xs font-medium px-3 py-1.5 rounded-full " + (myLeadsOnly ? "bg-gold text-ink" : "border border-white/20 text-white")}>Just my leads</button>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="stub p-4"><div className="text-xs uppercase text-inkfaint">MTD leads</div><div className="font-display text-3xl mt-1">{mtd}</div></div>
            <div className="stub p-4"><div className="text-xs uppercase text-inkfaint">This week</div><div className="font-display text-3xl mt-1">{wtd}</div></div>
            <div className="stub p-4"><div className="text-xs uppercase text-inkfaint">Conversion rate</div><div className="font-display text-3xl mt-1 text-golddeep">{convRate}%</div></div>
            <div className="stub p-4"><div className="text-xs uppercase text-inkfaint">Avg. days to check-in</div><div className="font-display text-3xl mt-1">{avgDays ?? "—"}</div></div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="stub p-4"><div className="text-xs uppercase text-inkfaint">Total leads</div><div className="font-display text-3xl mt-1">{analyticsLeads.length}</div></div>
            <div className="stub p-4"><div className="text-xs uppercase text-inkfaint">Commission earned</div><div className="font-display text-3xl mt-1 text-golddeep">₹{totalComm.toLocaleString("en-IN")}</div></div>
            <div className="stub p-4"><div className="text-xs uppercase text-inkfaint">Avg. per booking</div><div className="font-display text-3xl mt-1">{avgComm !== null ? `₹${avgComm.toLocaleString("en-IN")}` : "—"}</div></div>
          </div>
          <div className="stub p-4">
            <div className="text-xs uppercase text-inkfaint">Projected pipeline value</div>
            <div className="font-display text-3xl mt-1 text-golddeep">{pipelineValue !== null ? `₹${pipelineValue.toLocaleString("en-IN")}` : "—"}</div>
            <div className="text-xs text-inkfaint mt-1">Estimate based on your active leads, historical conversion rate, and average commission — not a guarantee.</div>
          </div>
          <div className="stub p-5">
            <div className="text-sm font-medium mb-3">Leads over the last 30 days</div>
            <div style={{ width: "100%", height: 220 }}>
              <ResponsiveContainer>
                <LineChart data={trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E3D6" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={4} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={24} />
                  <Tooltip />
                  <Line type="monotone" dataKey="count" stroke="#C9A227" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="stub p-5">
            <div className="text-sm font-medium mb-3">Conversion funnel</div>
            <div style={{ width: "100%", height: 220 }}>
              <ResponsiveContainer>
                <BarChart data={funnel} layout="vertical" margin={{ left: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E3D6" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10 }} />
                  <YAxis type="category" dataKey="stage" tick={{ fontSize: 11 }} width={110} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#C9A227" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-5">
            <div className="stub p-5">
              <div className="text-sm font-medium mb-3">By destination</div>
              <div style={{ width: "100%", height: 200 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={destinationBreakdown} dataKey="value" nameKey="name" outerRadius={70} label={{ fontSize: 10 }}>
                      {destinationBreakdown.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="stub p-5">
              <div className="text-sm font-medium mb-3">By budget range</div>
              <div style={{ width: "100%", height: 200 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={budgetBreakdown} dataKey="value" nameKey="name" outerRadius={70} label={{ fontSize: 10 }}>
                      {budgetBreakdown.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="stub p-5">
              <div className="text-sm font-medium mb-3">By day of week submitted</div>
              <div style={{ width: "100%", height: 200 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={dayOfWeekPie} dataKey="value" nameKey="name" outerRadius={70} label={{ fontSize: 10 }}>
                      {dayOfWeekPie.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="stub p-5">
              <div className="text-sm font-medium mb-3">Leads per counsellor</div>
              <div style={{ width: "100%", height: 200 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={leadsByCounsellorPie} dataKey="value" nameKey="name" outerRadius={70} label={{ fontSize: 10 }}>
                      {leadsByCounsellorPie.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="stub p-5">
              <div className="text-sm font-medium mb-3">Bookings per counsellor</div>
              <div style={{ width: "100%", height: 200 }}>
                {bookingsByCounsellorPie.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-inkfaint">No bookings yet.</div>
                ) : (
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={bookingsByCounsellorPie} dataKey="value" nameKey="name" outerRadius={70} label={{ fontSize: 10 }}>
                        {bookingsByCounsellorPie.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
            <div className="stub p-5 sm:col-span-2">
              <div className="text-sm font-medium mb-3">Commission by counsellor</div>
              <div style={{ width: "100%", height: 220 }}>
                {commissionByCounsellorPie.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-inkfaint">No commission recorded yet.</div>
                ) : (
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={commissionByCounsellorPie} dataKey="value" nameKey="name" outerRadius={80} label={({ name, value }) => `${name}: ₹${value.toLocaleString("en-IN")}`}>
                        {commissionByCounsellorPie.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                      </Pie>
                      <Tooltip formatter={(v) => `₹${v.toLocaleString("en-IN")}`} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
          {counsellorBoard.length > 1 && (
            <div className="stub p-5">
              <div className="text-sm font-medium mb-3">Counsellor leaderboard</div>
              <div className="space-y-2">
                {counsellorBoard.map((c, i) => {
                  const badge = counsellorBadge(c, i);
                  return (
                    <div key={c.name} className="flex items-center justify-between text-sm py-1.5 border-b border-line last:border-0">
                      <span>{i + 1}. {c.name} {badge && <span className="ml-1">{badge}</span>}</span>
                      <span className="text-inksoft">{c.total} leads · {c.rate}% converted · ₹{c.commission.toLocaleString("en-IN")}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "counsellors" && isPartnerAdmin && (
        <div className="space-y-3">
          {counsellorBoard.length === 0 && <div className="stub p-10 text-center text-sm text-inksoft">No counsellors have submitted leads yet.</div>}
          {counsellorBoard.map((c) => {
            const locked = (partnerInfo?.lockedCounsellors || []).some((n) => n.toLowerCase() === c.name.toLowerCase());
            return (
              <div key={c.name} className="stub p-4 flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="font-medium">{c.name}</div>
                  <div className="text-xs text-inkfaint mt-0.5">{c.total} leads · {c.rate}% converted</div>
                </div>
                <button onClick={() => toggleCounsellorLock(c.name, !locked)} className={"text-xs font-medium px-3 py-1.5 rounded-full " + (locked ? "bg-negativetint text-negative" : "border border-line")}>
                  {locked ? "Locked — click to unlock" : "Lock this counsellor"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
