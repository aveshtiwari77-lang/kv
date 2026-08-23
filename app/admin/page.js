"use client";

import { useState, useEffect, useCallback, useMemo } from "react";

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
    const headers = ["Counsellor", "Student Name", "Contact", "Course", "Destination", "Intake", "Budget", "Property", "Partner", "Referral Code", "Status", "Notes", "Submitted At"];
    const rows = leads.map((l) => [l.counsellorName, l.studentName, l.contact, l.course, l.destinationCity, l.intake, l.budgetRange, l.propertyType, l.partnerName, l.partnerCode, l.status, l.notes, new Date(l.createdAt).toISOString()]);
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
        <div className="stub p-4"><div className="text-xs uppercase text-inkfaint">Total leads</div><div className="font-display text-3xl mt-1">{stats.total}</div></div>
        <div className="stub p-4"><div className="text-xs uppercase text-inkfaint">New</div><div className="font-display text-3xl mt-1 text-golddeep">{stats.fresh}</div></div>
        <div className="stub p-4"><div className="text-xs uppercase text-inkfaint">In progress</div><div className="font-display text-3xl mt-1">{stats.inProgress}</div></div>
        <div className="stub p-4"><div className="text-xs uppercase text-inkfaint">Checked in</div><div className="font-display text-3xl mt-1">{stats.checkedIn}</div></div>
      </div>

      <div className="flex gap-2 mb-6">
        <button onClick={() => setSection("leads")} className={"px-4 py-2 rounded-lg text-sm font-medium " + (section === "leads" ? "bg-gold text-ink font-semibold" : "border border-white/20 text-white")}>Leads</button>
        <button onClick={() => setSection("partners")} className={"px-4 py-2 rounded-lg text-sm font-medium " + (section === "partners" ? "bg-gold text-ink font-semibold" : "border border-white/20 text-white")}>Partners ({partnerList.length})</button>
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
                      <div className="flex gap-2">
                        <input className={inputCls + " flex-1"} placeholder="Internal note (not visible to partner)" value={noteDrafts[l.id] ?? l.internalNote ?? ""} onChange={(e) => setNoteDrafts({ ...noteDrafts, [l.id]: e.target.value })} />
                        <button onClick={() => updateLead(l.id, { internalNote: noteDrafts[l.id] ?? l.internalNote ?? "" })} className="px-3 rounded-lg text-sm border border-line">Save</button>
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
    </div>
  );
}
