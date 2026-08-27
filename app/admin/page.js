"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar, PieChart, Pie, Cell,
} from "recharts";
import {
  monthToDateLeads, weekToDateLeads, conversionRate, funnelCounts, avgConversionDays,
  trendByDay, leaderboardByCounsellor, leaderboardByPartner, breakdownBy, sumByCounsellor,
  totalCommission, avgCommissionPerBooking, dayOfWeekBreakdown, staleLeads, isStale,
  projectedPipelineValue, CHART_COLORS,
} from "@/lib/analytics";

const STATUS_STEPS = ["New", "Contacted", "Booking In Progress", "Checked In"];
const NOT_INTERESTED = "Not Interested";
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
function csvEscape(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const inputCls = "w-full rounded-lg px-3 py-2.5 text-sm";

function Logo() {
  return (
    <div>
      <div className="font-display text-3xl">
        Nesta <span className="text-gold">Student</span>
      </div>
      <div className="text-[11px] uppercase tracking-[0.22em] mt-1 text-white/60">
        Internal — Team Dashboard
      </div>
      <div className="h-[2px] w-14 mt-2 bg-gradient-to-r from-gold to-transparent" />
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
          <div>
            <span className="font-medium">{h.status}</span>
            <span className="text-inkfaint"> — {fullDate(h.changedAt)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function CommentsThread({ lead, authHeaders, onPosted }) {
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);
  const comments = lead.comments || [];

  const post = async () => {
    if (!text.trim() || posting) return;
    setPosting(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/comments`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ text }),
      });
      if (res.ok) { setText(""); onPosted(); }
    } finally {
      setPosting(false);
    }
  };

  return (
    <div>
      <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
        {comments.length === 0 && <p className="text-xs text-inkfaint">No messages yet.</p>}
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
        <input
          className="flex-1 rounded-lg px-3 py-2 text-sm"
          placeholder="Reply to the partner..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && post()}
        />
        <button onClick={post} disabled={posting || !text.trim()} className="rounded-lg px-3 text-sm font-medium bg-gold text-ink disabled:opacity-50">Send</button>
      </div>
    </div>
  );
}

function StatCard({ label, value, accent }) {
  return (
    <div className="stub p-4">
      <div className="text-xs uppercase text-inkfaint">{label}</div>
      <div className="font-display text-3xl mt-1" style={accent ? { color: accent } : undefined}>{value}</div>
    </div>
  );
}

function counsellorBadge(entry, rank) {
  if (rank === 0 && entry.total >= 2) return "🏆 Top performer";
  if (entry.total >= 3 && entry.rate >= 50) return "⭐ High converter";
  return null;
}

export default function AdminPage() {
  const [passcode, setPasscode] = useState("");
  const [passInput, setPassInput] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [authError, setAuthError] = useState("");
  const [checking, setChecking] = useState(false);

  const [partners, setPartners] = useState({});
  const [leads, setLeads] = useState([]);
  const [syncedAt, setSyncedAt] = useState(null);
  const [section, setSection] = useState("leads");
  const [newPartnerName, setNewPartnerName] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [expandedId, setExpandedId] = useState(null);
  const [noteDrafts, setNoteDrafts] = useState({});
  const [commissionDrafts, setCommissionDrafts] = useState({});
  const [analyticsPartner, setAnalyticsPartner] = useState("All");

  const authHeaders = useMemo(
    () => ({ "Content-Type": "application/json", "x-admin-passcode": passcode }),
    [passcode]
  );

  const sync = useCallback(async (pass) => {
    const [pRes, lRes] = await Promise.all([
      fetch("/api/partners"),
      fetch("/api/leads", { headers: { "x-admin-passcode": pass } }),
    ]);
    if (lRes.status === 401) return false;
    setPartners(await pRes.json());
    setLeads(await lRes.json());
    setSyncedAt(Date.now());
    return true;
  }, []);

  useEffect(() => {
    if (!passcode) return;
    sync(passcode);
    const id = setInterval(() => sync(passcode), POLL_MS);
    return () => clearInterval(id);
  }, [passcode, sync]);

  const login = async (e) => {
    e.preventDefault();
    setChecking(true);
    setAuthError("");
    const ok = await sync(passInput);
    setChecking(false);
    if (!ok) return setAuthError("Incorrect passcode.");
    setPasscode(passInput);
  };

  const addPartner = async () => {
    if (!newPartnerName.trim()) return;
    const res = await fetch("/api/partners", { method: "POST", headers: authHeaders, body: JSON.stringify({ name: newPartnerName.trim() }) });
    if (res.ok) {
      setNewPartnerName("");
      sync(passcode);
    }
  };

  const updateLead = async (id, patch) => {
    await fetch(`/api/leads/${id}`, { method: "PATCH", headers: authHeaders, body: JSON.stringify(patch) });
    sync(passcode);
  };

  const deleteLead = async (id) => {
    if (!window.confirm("Delete this lead permanently? This can't be undone.")) return;
    await fetch(`/api/leads/${id}`, { method: "DELETE", headers: authHeaders });
    sync(passcode);
  };

  const exportCSV = () => {
    const headers = ["Counsellor", "Student Name", "Contact", "Course", "Destination", "Intake", "Budget", "Property", "Partner", "Referral Code", "Status", "Commission Amount", "Notes", "Submitted At"];
    const rows = leads.map((l) => [l.counsellorName, l.studentName, l.contact, l.course, l.destinationCity, l.intake, l.budgetRange, l.propertyType, l.partnerName, l.partnerCode, l.status, l.commissionAmount ?? "", l.notes, new Date(l.createdAt).toISOString()]);
    const csv = [headers, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "nesta-leads.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const stats = useMemo(() => ({
    total: leads.length,
    fresh: leads.filter((l) => l.status === "New").length,
    inProgress: leads.filter((l) => l.status === "Contacted" || l.status === "Booking In Progress").length,
    checkedIn: leads.filter((l) => l.status === "Checked In").length,
  }), [leads]);

  const filtered = useMemo(() => leads
    .filter((l) => statusFilter === "All" || l.status === statusFilter)
    .filter((l) => !search.trim() || [l.studentName, l.partnerName, l.destinationCity].join(" ").toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => b.createdAt - a.createdAt), [leads, search, statusFilter]);

  const partnerList = Object.entries(partners).sort((a, b) => b[1].createdAt - a[1].createdAt);

  // ---- Analytics (optionally scoped to one partner) ----
  const analyticsLeads = analyticsPartner === "All" ? leads : leads.filter((l) => l.partnerName === analyticsPartner);
  const mtd = monthToDateLeads(analyticsLeads);
  const wtd = weekToDateLeads(analyticsLeads);
  const convRate = conversionRate(analyticsLeads);
  const avgDays = avgConversionDays(analyticsLeads);
  const funnel = funnelCounts(analyticsLeads);
  const trend = trendByDay(analyticsLeads, 30);
  const partnerBoard = leaderboardByPartner(leads);
  const counsellorBoard = leaderboardByCounsellor(analyticsLeads);
  const destinationBreakdown = breakdownBy(analyticsLeads, "destinationCity");
  const budgetBreakdown = breakdownBy(analyticsLeads, "budgetRange");
  const leadsByCounsellorPie = breakdownBy(analyticsLeads, "counsellorName");
  const bookingsByCounsellorPie = breakdownBy(analyticsLeads.filter((l) => l.status === "Checked In"), "counsellorName");
  const commissionByCounsellorPie = sumByCounsellor(analyticsLeads, (l) => (l.status === "Checked In" ? l.commissionAmount : 0));
  const totalComm = totalCommission(analyticsLeads);
  const avgComm = avgCommissionPerBooking(analyticsLeads);
  const dayOfWeekPie = dayOfWeekBreakdown(analyticsLeads);
  const stale = staleLeads(analyticsLeads, 7);
  const pipelineValue = projectedPipelineValue(analyticsLeads);

  if (!passcode) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="w-full max-w-sm">
          <div className="mb-6"><Logo /></div>
          <form onSubmit={login} className="stub p-6">
            <label className="block">
              <span className="text-sm font-medium">Admin passcode *</span>
              <div className="relative mt-1.5">
                <input
                  type={showPass ? "text" : "password"}
                  autoComplete="off"
                  className={inputCls + " pr-16"}
                  value={passInput}
                  onChange={(e) => { setPassInput(e.target.value); setAuthError(""); }}
                  autoFocus
                />
                <button type="button" onClick={() => setShowPass((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-medium text-golddeep">
                  {showPass ? "Hide" : "Show"}
                </button>
              </div>
            </label>
            {authError && <p className="text-xs mt-2 text-negative">{authError}</p>}
            <button type="submit" disabled={checking} className="w-full rounded-lg py-2.5 text-sm font-semibold mt-5 bg-gold text-ink hover:bg-golddeep disabled:opacity-50">
              {checking ? "Checking..." : "Enter"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen px-4 py-8 max-w-5xl mx-auto">
      <div className="flex items-start justify-between mb-6 flex-wrap gap-3">
        <Logo />
        {syncedAt && <span className="text-xs text-white/50">Synced {timeAgo(syncedAt)}</span>}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <StatCard label="Total leads" value={stats.total} />
        <StatCard label="New" value={stats.fresh} accent="var(--gold-deep, #A3801C)" />
        <StatCard label="In progress" value={stats.inProgress} />
        <StatCard label="Checked in" value={stats.checkedIn} />
      </div>

      <div className="flex gap-2 mb-6 flex-wrap">
        <button onClick={() => setSection("leads")} className={"px-4 py-2 rounded-lg text-sm font-medium " + (section === "leads" ? "bg-gold text-ink font-semibold" : "border border-white/20 text-white")}>Leads</button>
        <button onClick={() => setSection("partners")} className={"px-4 py-2 rounded-lg text-sm font-medium " + (section === "partners" ? "bg-gold text-ink font-semibold" : "border border-white/20 text-white")}>Partners ({partnerList.length})</button>
        <button onClick={() => setSection("analytics")} className={"px-4 py-2 rounded-lg text-sm font-medium " + (section === "analytics" ? "bg-gold text-ink font-semibold" : "border border-white/20 text-white")}>Analytics</button>
        <button onClick={exportCSV} className="ml-auto px-4 py-2 rounded-lg text-sm font-medium border border-white/20 text-white">Export CSV</button>
      </div>

      {section === "leads" && (
        <div>
          <div className="flex flex-wrap gap-3 mb-4">
            <input className={inputCls + " flex-1 min-w-[180px]"} placeholder="Search student, partner, city..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className={inputCls + " w-auto"} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option>All</option>
              {STATUS_STEPS.map((s) => <option key={s}>{s}</option>)}
              <option>{NOT_INTERESTED}</option>
            </select>
          </div>

          {filtered.length === 0 && <div className="stub p-10 text-center text-sm text-inksoft">No leads match right now.</div>}

          <div className="space-y-3">
            {filtered.map((l) => {
              const expanded = expandedId === l.id;
              return (
                <div key={l.id} className="stub p-5">
                  <div className="flex items-start justify-between gap-3 flex-wrap cursor-pointer" onClick={() => setExpandedId(expanded ? null : l.id)}>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display text-lg">{l.studentName}</span>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-goldtint text-golddeep">{l.partnerName}</span>
                        {l.locked && <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-negativetint text-negative">LOCKED BY PARTNER ADMIN</span>}
                        {isStale(l) && <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-negativetint text-negative">NEEDS ATTENTION</span>}
                      </div>
                      <div className="text-sm text-inksoft mt-0.5">{l.course} · {l.destinationCity} · {l.intake}</div>
                    </div>
                    <span className={"text-xs font-medium px-2.5 py-1 rounded-full whitespace-nowrap " + (l.status === NOT_INTERESTED ? "bg-negativetint text-negative" : "bg-goldtint text-golddeep")}>
                      {l.status}
                    </span>
                  </div>

                  {expanded && (
                    <div className="mt-5 pt-5 border-t border-line space-y-4">
                      <div className="grid sm:grid-cols-2 gap-3 text-sm">
                        <div><span className="text-inkfaint">Counsellor: </span>{l.counsellorName}</div>
                        <div><span className="text-inkfaint">Contact: </span>{l.contact}</div>
                        <div><span className="text-inkfaint">Budget: </span>{l.budgetRange}</div>
                        <div><span className="text-inkfaint">Property preference: </span>{l.propertyType}</div>
                        <div><span className="text-inkfaint">Submitted: </span>{timeAgo(l.createdAt)}</div>
                      </div>
                      {l.notes && <div className="text-sm rounded-lg p-3 bg-[#F1F0EC]"><span className="font-medium">Partner notes: </span>{l.notes}</div>}

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-inksoft">Update status:</span>
                        {[...STATUS_STEPS, NOT_INTERESTED].map((s) => (
                          <button key={s} onClick={() => updateLead(l.id, { status: s })} className={"text-xs font-medium px-2.5 py-1.5 rounded-full " + (l.status === s ? "bg-gold text-ink font-semibold" : "border border-line")}>
                            {s}
                          </button>
                        ))}
                      </div>

                      <div>
                        <div className="text-xs font-medium uppercase tracking-wide text-inkfaint mb-2">Status history</div>
                        <Timeline history={l.statusHistory} />
                      </div>

                      <div className="flex gap-2">
                        <input className={inputCls + " flex-1"} placeholder="Internal note (not visible to partner)" value={noteDrafts[l.id] ?? l.internalNote ?? ""} onChange={(e) => setNoteDrafts({ ...noteDrafts, [l.id]: e.target.value })} />
                        <button onClick={() => updateLead(l.id, { internalNote: noteDrafts[l.id] ?? l.internalNote ?? "" })} className="px-3 rounded-lg text-sm border border-line">Save</button>
                      </div>

                      <div className="flex gap-2 items-center">
                        <label className="text-sm text-inksoft whitespace-nowrap">Commission amount (₹):</label>
                        <input
                          type="number"
                          className={inputCls + " flex-1"}
                          placeholder="e.g. 15000"
                          value={commissionDrafts[l.id] ?? l.commissionAmount ?? ""}
                          onChange={(e) => setCommissionDrafts({ ...commissionDrafts, [l.id]: e.target.value })}
                        />
                        <button
                          onClick={() => updateLead(l.id, { commissionAmount: Number(commissionDrafts[l.id] ?? l.commissionAmount ?? 0) })}
                          className="px-3 rounded-lg text-sm border border-line"
                        >
                          Save
                        </button>
                      </div>
                      {l.status !== "Checked In" && (
                        <p className="text-xs text-inkfaint -mt-2">Only counted in totals once this lead reaches Checked In.</p>
                      )}

                      <div>
                        <div className="text-xs font-medium uppercase tracking-wide text-inkfaint mb-2">Messages with partner</div>
                        <CommentsThread lead={l} authHeaders={authHeaders} onPosted={() => sync(passcode)} />
                      </div>

                      <div className="flex justify-end">
                        <button onClick={() => deleteLead(l.id)} className="text-xs font-medium text-negative">Delete this lead permanently</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {section === "partners" && (
        <div>
          <div className="stub p-5 mb-5">
            <div className="text-sm font-medium mb-2">Add a new education partner</div>
            <div className="flex gap-2 flex-wrap">
              <input className={inputCls + " flex-1 min-w-[200px]"} placeholder="Consultancy name" value={newPartnerName} onChange={(e) => setNewPartnerName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addPartner()} />
              <button onClick={addPartner} className="rounded-lg px-4 text-sm font-semibold bg-gold text-ink hover:bg-golddeep">Generate code</button>
            </div>
          </div>
          <div className="space-y-2.5">
            {partnerList.map(([code, p]) => {
              const leadCount = leads.filter((l) => l.partnerCode === code).length;
              return (
                <div key={code} className="stub p-4 flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <div className="font-medium">{p.name}</div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="font-mono text-xs px-2 py-0.5 rounded bg-goldtint text-golddeep">{code}</span>
                      <span className="text-xs text-inkfaint">{leadCount} lead{leadCount === 1 ? "" : "s"}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {section === "analytics" && (
        <div className="space-y-5">
          <select className={inputCls + " w-auto"} value={analyticsPartner} onChange={(e) => setAnalyticsPartner(e.target.value)}>
            <option value="All">All partners</option>
            {partnerList.map(([code, p]) => <option key={code} value={p.name}>{p.name}</option>)}
          </select>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatCard label="MTD leads" value={mtd} />
            <StatCard label="This week" value={wtd} />
            <StatCard label="Conversion rate" value={`${convRate}%`} accent="#A3801C" />
            <StatCard label="Avg. days to check-in" value={avgDays ?? "—"} />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <StatCard label="Total leads" value={analyticsLeads.length} />
            <StatCard label="Total commission" value={`₹${totalComm.toLocaleString("en-IN")}`} accent="#A3801C" />
            <StatCard label="Avg. commission/booking" value={avgComm !== null ? `₹${avgComm.toLocaleString("en-IN")}` : "—"} />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-2 gap-3">
            <StatCard label="Needs attention (7+ days stuck)" value={stale.length} accent={stale.length > 0 ? "#8B2E2E" : undefined} />
            <StatCard label="Projected pipeline value" value={pipelineValue !== null ? `₹${pipelineValue.toLocaleString("en-IN")}` : "—"} accent="#A3801C" />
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

          {analyticsPartner === "All" && partnerBoard.length > 0 && (
            <div className="stub p-5">
              <div className="text-sm font-medium mb-3">Partner leaderboard</div>
              <div className="space-y-2">
                {partnerBoard.map((p, i) => (
                  <div key={p.name} className="flex items-center justify-between text-sm py-1.5 border-b border-line last:border-0">
                    <span>{i + 1}. {p.name}</span>
                    <span className="text-inksoft">{p.total} leads · {p.rate}% converted · ₹{p.commission.toLocaleString("en-IN")}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {counsellorBoard.length > 0 && (
            <div className="stub p-5">
              <div className="text-sm font-medium mb-3">Counsellor leaderboard{analyticsPartner !== "All" ? ` — ${analyticsPartner}` : ""}</div>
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
    </div>
  );
}
