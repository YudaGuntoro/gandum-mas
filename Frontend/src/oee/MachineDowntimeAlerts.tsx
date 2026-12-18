"use client";
import { confirmAction } from "@/components/common/ConfirmationHost";
import { useEffect, useState } from "react";
import { causeGroups } from "./causeGroups";
import { Button, Notice, number, permissions, request, type Masters, type Row } from "./shared";

type MachineEvent = { id: number; externalId: string; startAt: string; endAt: string };
const showTime = (value: string) => new Date(value).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const duration = (event: MachineEvent) => (Date.parse(event.endAt) - Date.parse(event.startAt)) / 60000;

export default function MachineDowntimeAlerts({ row, masters, onConfirmed, onDirtyChange, onBusyChange }: { row: Row; masters: Masters; onConfirmed: () => void; onDirtyChange: (value: boolean) => void; onBusyChange: (value: boolean) => void }) {
  const [events, setEvents] = useState<MachineEvent[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [category, setCategory] = useState("");
  const [selectedGroup, setSelectedGroup] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const canConfirm = permissions().operate && ["DRAFT", "REJECTED"].includes(row.plan.status) && !row.plan.schedule?.offProduction;
  const categories = masters.downtimeTypes.filter(item => item.category === "UNPLANNED");
  useEffect(() => {
    const abort = new AbortController();
    const load = () => request<MachineEvent[]>(`/plans/${row.plan.id}/machine-downtime-events`, "GET", undefined, abort.signal).then(data => { setEvents(data); setLoadError(""); }).catch(e => { if (!abort.signal.aborted) setLoadError(e.message); });
    void load(); const timer = window.setInterval(load, 15000);
    return () => { abort.abort(); window.clearInterval(timer); };
  }, [row.plan.id, version]);
  const current = events.find(event => event.id === selectedId);
  async function select(id: number | null) {
    if (busy || ((category || reason) && !await confirmAction("Discard the unconfirmed downtime details?"))) return;
    setSelectedId(id); setCategory(""); setSelectedGroup(""); setReason(""); setError(""); onDirtyChange(false);
  }
  async function confirm() {
    if (!current || !category || !reason.trim() || busy) return;
    setBusy(true); onBusyChange(true); setError("");
    try { await request(`/machine-downtime-events/${current.id}/confirm`, "POST", { downtimeTypeId: Number(category), reason: reason.trim() }); setCategory(""); setSelectedGroup(""); setReason(""); setSelectedId(null); onDirtyChange(false); setEvents(items => items.filter(item => item.id !== current.id)); setVersion(v => v + 1); onConfirmed(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to confirm downtime."); }
    finally { setBusy(false); onBusyChange(false); }
  }
  if (!events.length && !loadError && !selectedId) return null;
  const detail = current && <div className="space-y-5 rounded-xl border border-gray-200 p-4 dark:border-gray-700 sm:p-5"><div><h3 className="font-semibold text-gray-900 dark:text-white">Confirm downtime reason</h3><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{showTime(current.startAt)} - {showTime(current.endAt)} <span aria-hidden="true">&#183;</span> {number(duration(current))} minutes</p></div>
        {error && <Notice error>{error}</Notice>}
        {!canConfirm && <Notice>This report is read-only. An operator or supervisor can confirm events while the report is open.</Notice>}
        {!categories.length && <Notice>No unplanned downtime categories are configured. Ask a supervisor to add one in Configuration.</Notice>}
        <fieldset disabled={!canConfirm || busy}><legend className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-200">Downtime classification</legend><div className="grid gap-3 sm:grid-cols-2">{causeGroups.map(group => { const items = categories.filter(item => item.causeGroup === group.value); const active = selectedGroup === group.value; return <div key={group.value} className={`rounded-xl border p-4 transition ${active ? "border-orange-500 bg-orange-50 ring-1 ring-orange-400 dark:border-orange-600 dark:bg-orange-900/30" : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800/60"}`}><label className="flex cursor-pointer items-start gap-3"><input type="radio" name={`machine-event-group-${current.id}`} checked={active} onChange={() => { setSelectedGroup(group.value); setCategory(""); onDirtyChange(!!reason); }} className="mt-1 h-4 w-4 accent-orange-600" /><span><span className="block text-sm font-semibold text-gray-800 dark:text-gray-100">{group.label}</span><span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{group.description}</span></span></label><select aria-label={`${group.label} classification`} value={active ? category : ""} disabled={!active || !items.length} onChange={e => { setCategory(e.target.value); onDirtyChange(!!e.target.value || !!reason); }} className="mt-3 h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 disabled:opacity-60 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"><option value="">{items.length ? "Select classification" : "No classifications configured"}</option>{items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>; })}</div></fieldset>
        {categories.some(item => !item.causeGroup) && <div className="rounded-lg border border-gray-200 p-4 dark:border-gray-700"><label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">Other classifications <select value={selectedGroup === "OTHER" ? category : ""} disabled={!canConfirm || busy} onChange={e => { setSelectedGroup("OTHER"); setCategory(e.target.value); onDirtyChange(!!e.target.value || !!reason); }} className="mt-2 h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm font-normal dark:border-gray-700 dark:bg-gray-900"><option value="">Select unassigned classification</option>{categories.filter(item => !item.causeGroup).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><p className="mt-2 text-xs text-gray-500">A supervisor can assign these to a group in Configuration.</p></div>}
        <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300">Root cause notes / description<textarea value={reason} onChange={e => { setReason(e.target.value); onDirtyChange(!!category || !!e.target.value); }} maxLength={500} disabled={!canConfirm || busy} className="mt-2 min-h-24 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm font-normal text-gray-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/10 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white" placeholder="Describe the cause of the downtime" /></label>
        <div className="flex flex-wrap justify-end gap-3"><Button size="sm" variant="outline" disabled={busy} onClick={() => select(null)}>Cancel</Button><Button size="sm" disabled={!canConfirm || busy || !category || !reason.trim()} onClick={() => void confirm()}>{busy ? "Confirming..." : "Confirm reason"}</Button></div>
      </div>;
  return <section aria-labelledby="machine-alerts-title" className="overflow-hidden rounded-2xl border-2 border-orange-400 bg-white shadow-sm dark:border-orange-600 dark:bg-gray-900">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-orange-300 bg-orange-100 px-5 py-4 dark:border-orange-700 dark:bg-orange-900/60 sm:px-6"><div className="flex items-start gap-3"><span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-lg font-bold text-white dark:bg-orange-500 dark:text-white">!</span><div><h2 id="machine-alerts-title" className="text-base font-semibold text-gray-900 dark:text-white">Machine downtime notifications</h2><p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Select an event to review and confirm its cause.</p></div></div><div className="flex flex-col items-end gap-1"><span className="rounded-full bg-orange-600 px-3 py-1 text-xs font-semibold text-white dark:bg-orange-500 dark:text-white">{events.length} awaiting review</span><span className="text-xs font-semibold tabular-nums text-orange-800 dark:text-orange-200">Total downtime: {number(events.reduce((sum, event) => sum + duration(event), 0))} min</span></div></div>
    <div className="space-y-4 p-5 sm:p-6">
      {loadError && <Notice error>{loadError}</Notice>}
      <div className="space-y-2">{events.map(event => <div key={event.id} className="space-y-2"><button type="button" onClick={() => select(selectedId === event.id ? null : event.id)} disabled={busy} aria-expanded={selectedId === event.id} aria-controls={`machine-event-detail-${event.id}`} className={`flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition disabled:opacity-60 ${selectedId === event.id ? "border-orange-500 bg-orange-100 ring-1 ring-orange-400 dark:border-orange-500 dark:bg-orange-900/60 dark:ring-orange-500" : "border-orange-200 bg-orange-50 hover:border-orange-500 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/30 dark:hover:border-orange-500 dark:hover:bg-orange-900/40"}`}><span><span className="block text-sm font-semibold text-gray-800 dark:text-gray-100">{row.machine} {event.externalId.startsWith("DEMO-") && <span className="ml-1 rounded bg-orange-100 px-2 py-0.5 text-xs font-medium text-orange-800 dark:bg-orange-900 dark:text-orange-200">Demo</span>}</span><span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{showTime(event.startAt)} - {showTime(event.endAt)}</span></span><span className="flex items-center gap-3"><span className="text-sm font-semibold tabular-nums text-orange-700 dark:text-orange-300">{number(duration(event))} min</span><span className="text-xs font-medium text-brand-600 dark:text-brand-300">{selectedId === event.id ? "Close" : "Review"} <span aria-hidden="true">&#8250;</span></span></span></button>{selectedId === event.id && <div id={`machine-event-detail-${event.id}`}>{detail}</div>}</div>)}</div>
      {selectedId && !current && <Notice error>This event is no longer awaiting review. Refresh the plan to see the latest data.</Notice>}

    </div>
  </section>;
}
