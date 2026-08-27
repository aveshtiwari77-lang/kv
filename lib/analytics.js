// lib/analytics.js
//
// Pure functions that turn a flat array of leads into the numbers and chart
// data used across the partner and admin dashboards. Kept framework-free so
// both "use client" pages can import and use them identically.

export const FUNNEL_STAGES = ["New", "Contacted", "Booking In Progress", "Checked In"];

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function dayOfWeekBreakdown(leads) {
  const counts = new Array(7).fill(0);
  leads.forEach((l) => { counts[new Date(l.createdAt).getDay()] += 1; });
  return DAY_NAMES.map((name, i) => ({ name, value: counts[i] })).filter((d) => d.value > 0);
}

// Leads that haven't moved status in `days` and aren't in a terminal state —
// an operational safety net so nothing quietly stalls unnoticed.
export function staleLeads(leads, days = 7) {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return leads.filter((l) => {
    if (l.status === "Checked In" || l.status === "Not Interested") return false;
    const history = l.statusHistory || [];
    const lastChange = history.length ? history[history.length - 1].changedAt : l.createdAt;
    return lastChange < cutoff;
  });
}

export function isStale(lead, days = 7) {
  if (lead.status === "Checked In" || lead.status === "Not Interested") return false;
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const history = lead.statusHistory || [];
  const lastChange = history.length ? history[history.length - 1].changedAt : lead.createdAt;
  return lastChange < cutoff;
}

// A rough expected-value estimate for leads still active in the pipeline,
// based on this same partner/team's own historical conversion rate and
// average commission — not a guarantee, just a directional sense of what's
// still to come.
export function projectedPipelineValue(leads) {
  const active = leads.filter((l) => l.status !== "Checked In" && l.status !== "Not Interested");
  const rate = conversionRate(leads) / 100;
  const avgComm = avgCommissionPerBooking(leads);
  if (avgComm === null || active.length === 0) return null;
  return Math.round(active.length * rate * avgComm);
}

function isSameMonth(ts, ref) {
  const d = new Date(ts);
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();
}

export function monthToDateLeads(leads, now = new Date()) {
  return leads.filter((l) => isSameMonth(l.createdAt, now)).length;
}

// Rolling 7-day count, avoiding calendar-week edge cases.
export function weekToDateLeads(leads, days = 7) {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return leads.filter((l) => l.createdAt >= cutoff).length;
}

// Commission is only counted once a lead has actually reached Checked In —
// matching the real payout mechanism (commission is earned on a completed
// booking, not before).
export function totalCommission(leads) {
  return leads.reduce(
    (sum, l) => sum + (l.status === "Checked In" && typeof l.commissionAmount === "number" ? l.commissionAmount : 0),
    0
  );
}

export function avgCommissionPerBooking(leads) {
  const booked = leads.filter((l) => l.status === "Checked In" && typeof l.commissionAmount === "number");
  if (booked.length === 0) return null;
  return Math.round(totalCommission(leads) / booked.length);
}

export function sumByCounsellor(leads, valueFn) {
  const map = new Map();
  leads.forEach((l) => {
    const key = l.counsellorName;
    if (!key) return;
    map.set(key, (map.get(key) || 0) + (valueFn(l) || 0));
  });
  return Array.from(map.entries())
    .map(([name, value]) => ({ name, value }))
    .filter((e) => e.value > 0);
}

export function conversionRate(leads) {
  if (leads.length === 0) return 0;
  const checkedIn = leads.filter((l) => l.status === "Checked In").length;
  return Math.round((checkedIn / leads.length) * 100);
}

// For each funnel stage, count leads whose history shows they reached that
// stage at some point (not just their current status) — this gives a true
// funnel rather than a snapshot of where things sit today.
export function funnelCounts(leads) {
  return FUNNEL_STAGES.map((stage) => ({
    stage,
    count: leads.filter((l) => (l.statusHistory || []).some((h) => h.status === stage)).length,
  }));
}

// Average days between a lead's creation and the moment it reached
// "Checked In", for leads that have actually reached that stage.
export function avgConversionDays(leads) {
  const converted = leads
    .map((l) => {
      const hit = (l.statusHistory || []).find((h) => h.status === "Checked In");
      return hit ? (hit.changedAt - l.createdAt) / (1000 * 60 * 60 * 24) : null;
    })
    .filter((v) => v !== null);
  if (converted.length === 0) return null;
  return Math.round((converted.reduce((a, b) => a + b, 0) / converted.length) * 10) / 10;
}

// Daily lead counts for the last N days, for a trend line.
export function trendByDay(leads, days = 30) {
  const buckets = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(today);
    day.setDate(day.getDate() - i);
    buckets.push({ date: day, label: day.toLocaleDateString(undefined, { month: "short", day: "numeric" }), count: 0 });
  }
  leads.forEach((l) => {
    const d = new Date(l.createdAt);
    d.setHours(0, 0, 0, 0);
    const bucket = buckets.find((b) => b.date.getTime() === d.getTime());
    if (bucket) bucket.count += 1;
  });
  return buckets.map(({ label, count }) => ({ label, count }));
}

function leaderboard(leads, keyFn) {
  const map = new Map();
  leads.forEach((l) => {
    const key = keyFn(l);
    if (!key) return;
    if (!map.has(key)) map.set(key, { name: key, total: 0, checkedIn: 0, commission: 0 });
    const entry = map.get(key);
    entry.total += 1;
    if (l.status === "Checked In") {
      entry.checkedIn += 1;
      if (typeof l.commissionAmount === "number") entry.commission += l.commissionAmount;
    }
  });
  return Array.from(map.values())
    .map((e) => ({ ...e, rate: e.total ? Math.round((e.checkedIn / e.total) * 100) : 0 }))
    .sort((a, b) => b.total - a.total);
}

export const leaderboardByCounsellor = (leads) => leaderboard(leads, (l) => l.counsellorName);
export const leaderboardByPartner = (leads) => leaderboard(leads, (l) => l.partnerName);

export function breakdownBy(leads, field) {
  const map = new Map();
  leads.forEach((l) => {
    const key = l[field] || "Unspecified";
    map.set(key, (map.get(key) || 0) + 1);
  });
  return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
}

export const CHART_COLORS = ["#C9A227", "#17181A", "#8B2E2E", "#5B5C60", "#A3801C", "#93949A"];
