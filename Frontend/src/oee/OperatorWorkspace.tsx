"use client";
import { confirmAction } from "@/components/common/ConfirmationHost";
import { ActionButton } from "./ActionIcon";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import DowntimeEntry, { type EntryMode } from "./DowntimeEntry";
import MachineDowntimeAlerts from "./MachineDowntimeAlerts";
import DuePartsNotification from "./DuePartsNotification";
import { Button, ComponentCard, Notice, Records, number, permissions, request, useAction, type Downtime, type Masters, type Row } from "./shared";
import type { PlannedDowntime } from "./PlannedDowntimePage";

type BreakInterval = { name: string; startAt: string; endAt: string };
type Interval = { start: number; end: number; label: string; kind: "planned" | "break" | "unplanned" | "other"; pending?: boolean };
type OperatorData = { downs: Downtime[]; planned: PlannedDowntime[]; breaks: BreakInterval[] };
const colors = { planned: "bg-blue-500", break: "bg-amber-400", unplanned: "bg-rose-500", other: "bg-violet-500" };
const timeText = (timestamp: number) => new Date(timestamp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export default function OperatorWorkspace({ row, masters, refresh, onDirtyChange, onBusyChange }: { row: Row; masters: Masters; refresh: () => void; onDirtyChange?: (dirty: boolean) => void; onBusyChange?: (busy: boolean) => void }) {
  const router = useRouter();
  const action = useAction();
  const access = permissions();
  const locked = !["DRAFT", "REJECTED"].includes(row.plan.status) || !!row.plan.schedule?.offProduction;
  const entryUrl = `/quality?${new URLSearchParams({ entry: "1", plan: String(row.plan.id), date: row.plan.date.slice(0, 10), machineId: String(row.plan.machineId) })}`;
  const [data, setData] = useState<OperatorData | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [entryMode, setEntryMode] = useState<EntryMode>("manual");
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryDirty, setEntryDirty] = useState(false);
  const [entryBusy, setEntryBusy] = useState(false);
  const [alertDirty, setAlertDirty] = useState(false);
  const [alertBusy, setAlertBusy] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const first = window.setTimeout(update, 0);
    const interval = window.setInterval(update, 30000);
    window.addEventListener("focus", update);
    return () => { window.clearTimeout(first); window.clearInterval(interval); window.removeEventListener("focus", update); };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams({ date: row.plan.date.slice(0, 10), machineId: String(row.plan.machineId) });
    Promise.all([
      request<Downtime[]>(`/plans/${row.plan.id}/downtimes`, "GET", undefined, abort.signal),
      request<PlannedDowntime[]>(`/planned-downtimes?${params}`, "GET", undefined, abort.signal),
      request<BreakInterval[]>(`/plans/${row.plan.id}/breaks`, "GET", undefined, abort.signal),
    ]).then(([downs, planned, breaks]) => { setData({ downs, planned: planned.filter(item => item.shiftId === row.plan.shiftId), breaks }); setError(""); })
      .catch(e => { if (!abort.signal.aborted) { setData(null); setError(e.message); } });
    return () => abort.abort();
  }, [row.plan.id, row.plan.date, row.plan.machineId, row.plan.shiftId, version]);
  const reload = () => { setData(null); setVersion(v => v + 1); refresh(); };
  const shift = masters.shifts.find(item => item.id === row.plan.shiftId);
  const shiftStart = shift?.startTime ? Date.parse(`${row.plan.date.slice(0, 10)}T${shift.startTime.slice(0, 5)}:00`) : NaN;
  const startParts = shift?.startTime?.split(":").map(Number);
  const endParts = shift?.endTime?.split(":").map(Number);
  const shiftMinutes = row.plan.schedule?.grossMinutes ?? (startParts && endParts ? ((endParts[0] * 60 + endParts[1] - startParts[0] * 60 - startParts[1] + 1440) % 1440 || 1440) : 0);
  const shiftEnd = shiftStart + shiftMinutes * 60000;
  const overdue = !row.plan.schedule?.offProduction && !row.plan.productionCompletedAt && now !== null && shiftMinutes > 0 && Number.isFinite(shiftEnd) && now > shiftEnd;
  const schedule = row.plan.schedule;
  const breaks = data?.breaks.length ? data.breaks : schedule?.breakStartAt && schedule.breakEndAt ? [{ name: "Break", startAt: schedule.breakStartAt, endAt: schedule.breakEndAt }] : [];
  const categories = new Map(masters.downtimeTypes.map(item => [item.id, item]));
  const intervals: Interval[] = [
    ...(data?.planned ?? []).map(item => ({ start: Date.parse(item.startAt), end: Date.parse(item.endAt), label: `Scheduled stop: ${categories.get(item.downtimeTypeId)?.name ?? "Downtime"}`, kind: "planned" as const })),
    ...breaks.map(item => ({ start: Date.parse(item.startAt), end: Date.parse(item.endAt), label: item.name, kind: "break" as const })),
    ...(data?.downs ?? []).map(item => { const downtimeType = categories.get(item.downtimeTypeId); return { start: Date.parse(item.startAt), end: Date.parse(item.endAt), label: `${downtimeType?.name ?? "Downtime"} · ${item.verified ? "Verified" : "Awaiting verification"}`, kind: downtimeType?.category === "UNPLANNED" ? "unplanned" as const : "other" as const, pending: !item.verified }; }),
  ].filter(item => Number.isFinite(item.start) && Number.isFinite(item.end) && item.end > item.start);
  const shiftValid = Number.isFinite(shiftStart) && shiftMinutes > 0;
  const points = shiftValid ? [...new Set([shiftStart, shiftEnd, ...intervals.flatMap(item => [Math.max(shiftStart, Math.min(shiftEnd, item.start)), Math.max(shiftStart, Math.min(shiftEnd, item.end))])])].sort((a, b) => a - b) : [];
  const priority = { planned: 1, break: 2, unplanned: 3, other: 3 };
  const segments = points.slice(0, -1).map((startAt, index) => {
    const endAt = points[index + 1];
    const active = intervals.filter(item => item.start < endAt && item.end > startAt).sort((a, b) => priority[b.kind] - priority[a.kind]);
    return { start: startAt, end: endAt, active };
  });
  const minutes = (items: Interval[]) => items.reduce((sum, item) => sum + (item.end - item.start) / 60000, 0);
  const pdt = minutes(intervals.filter(item => item.kind === "planned"));
  const breakTotal = minutes(intervals.filter(item => item.kind === "break"));
  const verifiedUpdt = minutes(intervals.filter(item => item.kind === "unplanned" && !item.pending));
  const pending = (data?.downs ?? []).filter(item => !item.verified).length;
  const noBreakSnapshot = !!data && breaks.length === 0 && (shift?.breakMinutes ?? 0) > 0 && !row.plan.schedule?.offProduction;
  const busy = entryBusy || alertBusy || action.busy;
  const changeDirty = (value: boolean) => { setEntryDirty(value); onDirtyChange?.(value || alertDirty); };
  const changeBusy = (value: boolean) => { setEntryBusy(value); onBusyChange?.(value); };
  const changeAlertDirty = (value: boolean) => { setAlertDirty(value); onDirtyChange?.(value || entryDirty); };
  const changeAlertBusy = (value: boolean) => { setAlertBusy(value); onBusyChange?.(value || entryBusy); };
  async function finishProduction() {
    onBusyChange?.(true);
    try { await action.run(async () => { await request(`/plans/${row.plan.id}/finish-production`, "POST"); refresh(); }, "Production finished. Enter the production results."); }
    finally { onBusyChange?.(false); }
  }
  async function verify(id: number) {
    onBusyChange?.(true);
    try { await action.run(async () => { await request(`/downtimes/${id}/verify`, "POST"); reload(); }, "Downtime verified. OEE updated."); }
    finally { onBusyChange?.(false); }
  }
  return <div className="space-y-5">
    {action.notice}{error && <Notice error>{error}</Notice>}
    <div className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border-2 p-5 ${row.plan.schedule?.offProduction ? "border-gray-300 bg-gray-100 text-gray-800 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" : row.plan.productionCompletedAt ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100" : overdue ? "border-red-400 bg-red-50 text-red-800 dark:border-red-600 dark:bg-red-950/40 dark:text-red-200" : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"}`}>
      <div role="status" className="w-full text-center"><p className="text-xs font-semibold uppercase tracking-wide opacity-80">Production Status</p><p className="mt-1 text-xl font-bold uppercase tracking-wide">{row.plan.schedule?.offProduction ? "OFF Production" : row.plan.productionCompletedAt ? "Production finished" : overdue ? "Overdue" : "Production not finished"}</p>{overdue && <p className="mt-1 text-sm">Planned shift ended {new Date(shiftEnd).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}. Production has not been marked finished.</p>}</div>
    </div>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[
      { color: "border-sky-300 bg-sky-100 text-sky-950 dark:border-sky-700 dark:bg-sky-900/50 dark:text-sky-100", label: "Planned Production", value: number(row.plan.plannedMinutes), unit: "min" },
      { color: "border-rose-300 bg-rose-100 text-rose-950 dark:border-rose-700 dark:bg-rose-900/50 dark:text-rose-100", label: "Unplanned Downtime", value: data ? number(verifiedUpdt) : "—", unit: "verified min" },
      { color: "border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-100", label: "Awaiting Verification", value: data ? number(pending) : "—", unit: "events" },
      { color: "border-emerald-300 bg-emerald-100 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-100", label: "Break / Planned Stop", value: data ? `${noBreakSnapshot ? "—" : number(breakTotal)} / ${number(pdt)}` : "—", unit: "min" },
    ].map(item => <div key={item.label} className={`rounded-xl border p-4 ${item.color}`}><p className="text-xs font-semibold opacity-80">{item.label}</p><p className="mt-2 text-xl font-bold tabular-nums">{item.value} <span className="text-xs font-medium opacity-80">{item.unit}</span></p></div>)}</div>
    <MachineDowntimeAlerts row={row} masters={masters} onConfirmed={reload} onDirtyChange={changeAlertDirty} onBusyChange={changeAlertBusy} />
    <Modal isOpen={entryOpen && !locked} onClose={async () => { if (busy) return; if (entryDirty && !await confirmAction("Discard this unsaved downtime entry?")) return; changeDirty(false); setEntryOpen(false); }} showCloseButton={false} className="mx-4 max-h-[90vh] max-w-6xl overflow-y-auto p-4 sm:p-6"><div role="dialog" aria-modal="true" aria-label="Downtime entry" className="space-y-3"><div className="flex items-center justify-between gap-4 rounded-xl border border-orange-200 bg-orange-100 px-5 py-4 dark:border-orange-800 dark:bg-orange-900/50"><div><h2 className="text-base font-semibold text-orange-950 dark:text-orange-100">{entryMode === "manual" ? "Manual Downtime" : entryMode === "changeover" ? "Product Change Over" : "Cleaning End Shift"}</h2><p className="mt-1 text-sm text-orange-800 dark:text-orange-200">Enter the downtime details for this shift.</p></div><button type="button" aria-label="Close downtime form" disabled={busy} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-orange-800 transition hover:bg-orange-200 disabled:opacity-50 dark:text-orange-100 dark:hover:bg-orange-800" onClick={async () => { if (entryDirty && !await confirmAction("Discard this unsaved downtime entry?")) return; changeDirty(false); setEntryOpen(false); }}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg></button></div>{entryOpen && <DowntimeEntry key={entryMode} mode={entryMode} row={row} masters={masters} events={data?.downs ?? []} shiftStart={shiftStart} shiftEnd={shiftEnd} excluded={intervals.filter(item => item.kind === "planned" || item.kind === "break")} ready={!!data && !error && !action.busy} onSaved={() => { setEntryOpen(false); reload(); }} onDirtyChange={changeDirty} onBusyChange={changeBusy} />}</div></Modal>
    <Records title="Shift Problems & Downtime" rows={data?.downs ?? []} loading={!data && !error} minWidth="960px" columns={[
      { key: "startAt", header: "Start", accessor: d => d.startAt.replace("T", " ").slice(0, 16) },
      { key: "endAt", header: "End", accessor: d => d.endAt.replace("T", " ").slice(0, 16) },
      { key: "duration", header: "Minutes", accessor: d => number((Date.parse(d.endAt) - Date.parse(d.startAt)) / 60000) },
      { key: "type", header: "Category", accessor: d => <div><p className="font-medium">{categories.get(d.downtimeTypeId)?.name ?? "—"}</p><p className="mt-1 text-xs text-gray-500">{categories.get(d.downtimeTypeId)?.category === "UNPLANNED" ? "Unplanned" : categories.get(d.downtimeTypeId)?.category === "PLANNED" ? "Planned" : "Unclassified"}</p></div> },
      { key: "machineState", header: "Machine State", accessor: d => ({ IDLE: "Idle / Starved", HELD: "Held / Holding", STOPPED: "Stopped / Stopping", ABORTED: "Aborted / Aborting" }[d.machineState ?? ""] ?? "—") },
      { key: "reason", header: "Problem / Details", accessor: d => <p className="max-w-sm whitespace-pre-wrap break-words">{d.reason}</p> },
      { key: "verified", header: "Verification", accessor: d => <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${d.verified ? "bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-300" : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"}`}>{d.verified ? `Verified · ${d.verifiedBy || "—"}` : "Awaiting verification"}</span> },
      { key: "action", header: "Action", accessor: d => !d.verified && access.manage && !locked ? <ActionButton kind="verify" label="Verify downtime" disabled={busy} onClick={() => void verify(d.id)} /> : "—" },
    ]} />
    <ComponentCard title="Shift Timeline" desc="Running indicates no recorded stop; it is not live machine status.">
      {!data && !error ? <p className="py-8 text-center text-sm text-gray-500">Loading timeline…</p> : !data || !shiftValid ? <p className="py-8 text-center text-sm text-gray-500">Timeline unavailable for this shift.</p> : <div className="space-y-4">
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-600 dark:text-gray-300">{[{ label: "Running (no stop recorded)", color: "bg-green-500" }, { label: "Planned stop (scheduled)", color: colors.planned }, { label: "Unplanned stop (unexpected)", color: colors.unplanned }, { label: "Break", color: colors.break }, { label: "Other recorded", color: colors.other }].map(item => <span key={item.label} className="flex items-center gap-2"><span className={`size-2.5 rounded-full ${item.color}`} />{item.label}</span>)}<span>Striped = awaiting verification</span></div>
        <div className="flex h-12 overflow-hidden rounded-lg bg-gray-200 dark:bg-gray-700" role="img" aria-label={`Timeline from ${timeText(shiftStart)} to ${timeText(shiftEnd)}; details follow below`}>{segments.map(segment => { const top = segment.active[0]; const title = segment.active.length ? segment.active.map(item => item.label).join(" / ") : "Running (no stop recorded)"; return <div key={segment.start} title={`${timeText(segment.start)}–${timeText(segment.end)}: ${title}`} className={top ? colors[top.kind] : "bg-green-500"} style={{ width: `${(segment.end - segment.start) / (shiftEnd - shiftStart) * 100}%`, ...(top?.pending ? { backgroundImage: "repeating-linear-gradient(135deg, transparent, transparent 5px, rgba(255,255,255,.35) 5px, rgba(255,255,255,.35) 9px)" } : {}) }} />; })}</div>
        <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400">{[0, .25, .5, .75, 1].map(part => <span key={part}>{timeText(shiftStart + (shiftEnd - shiftStart) * part)}{part === 1 && new Date(shiftEnd).getDate() !== new Date(shiftStart).getDate() ? " +1 day" : ""}</span>)}</div>
        <p className="text-xs leading-5 text-gray-500">A planned stop is scheduled in advance, such as cleaning or changeover. An unplanned stop is unexpected, such as a breakdown or material delay. Overlapping breaks and planned stops are excluded once from production time.</p>
        {intervals.length > 0 && <details className="text-sm text-gray-600 dark:text-gray-300"><summary className="cursor-pointer font-medium text-brand-600 dark:text-brand-300">View timeline event details</summary><ul className="mt-3 space-y-2">{[...intervals].sort((a, b) => a.start - b.start).map((item, index) => <li key={`${item.start}-${index}`} className="flex flex-wrap gap-x-3 gap-y-1"><span className="tabular-nums">{new Date(item.start).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} – {new Date(item.end).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span><span>{item.label}</span></li>)}</ul></details>}
        {noBreakSnapshot && <Notice>Break times were not saved for this older plan, so its break cannot be shown on the timeline.</Notice>}
      </div>}
    </ComponentCard>
    <DuePartsNotification key={row.plan.machineId} machineId={row.plan.machineId} machineName={row.machine} />
    <section aria-labelledby="shift-actions-title" className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900 sm:p-6">
      <div className="mb-5"><h2 id="shift-actions-title" className="text-base font-semibold text-gray-900 dark:text-white">Shift actions</h2><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{locked ? "This report is locked; downtime entries are unavailable." : "Record an event or continue to production results."}</p></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{([{ mode: "manual", label: "Add Manual Downtime", detail: "Record an unplanned stop", icon: "/images/shift-actions/downtime.webp", card: "border-orange-400 bg-orange-100 hover:border-orange-600 hover:bg-orange-200 dark:border-orange-600 dark:bg-orange-900/60 dark:hover:bg-orange-900/80", badge: "bg-white text-orange-700 dark:bg-orange-100 dark:text-orange-700" }, { mode: "changeover", label: "Product Change Over", detail: "Record changeover time", icon: "/images/shift-actions/changeover.png", card: "border-sky-400 bg-sky-100 hover:border-sky-600 hover:bg-sky-200 dark:border-sky-600 dark:bg-sky-900/60 dark:hover:bg-sky-900/80", badge: "bg-white text-sky-700 dark:bg-sky-100 dark:text-sky-700" }, { mode: "cleaning", label: "Cleaning End Shift", detail: "Record cleaning time", icon: "/images/shift-actions/cleaning.png", card: "border-emerald-400 bg-emerald-100 hover:border-emerald-600 hover:bg-emerald-200 dark:border-emerald-600 dark:bg-emerald-900/60 dark:hover:bg-emerald-900/80", badge: "bg-white text-emerald-700 dark:bg-emerald-100 dark:text-emerald-700" }] as const).map(item => <button key={item.mode} type="button" disabled={busy || locked || !access.operate} onClick={async () => { if (entryMode !== item.mode && entryDirty && !await confirmAction("Discard this unsaved downtime entry?")) return; if (entryMode !== item.mode) { changeDirty(false); setEntryMode(item.mode); } setEntryOpen(true); }} className={`flex min-h-20 items-center gap-3 rounded-xl border px-4 py-3 text-left transition disabled:opacity-50 ${item.card}`}><span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xl font-medium ${item.badge}`}><Image src={item.icon} alt="" width={32} height={32} className="h-8 w-8 object-contain" /></span><span><span className="block text-sm font-semibold text-gray-800 dark:text-white/90">{item.label}</span><span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{item.detail}</span></span></button>)}</div>
      <div className="mt-5 flex flex-col gap-3 border-t border-gray-100 pt-5 dark:border-gray-800 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm text-gray-500 dark:text-gray-400">{row.plan.schedule?.offProduction ? "OFF Production does not have shift data to enter." : row.plan.productionCompletedAt ? "Production is finished. Continue to results." : "Finish production before entering results."}</p><div className="flex flex-col gap-3 sm:flex-row">{access.operate && !locked && !row.plan.productionCompletedAt && <Button size="sm" variant="outline" disabled={busy || entryDirty || alertDirty} onClick={() => void finishProduction()}>Finish Production</Button>}{!row.plan.productionCompletedAt || row.plan.schedule?.offProduction ? <button type="button" disabled className="inline-flex min-h-11 cursor-not-allowed items-center justify-center rounded-lg bg-gray-300 px-5 py-3 text-sm font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-400">Enter Shift Data <span aria-hidden="true" className="ml-2">&#8594;</span></button> : <Link href={entryUrl} onClick={event => { if (busy) { event.preventDefault(); return; } if (entryDirty || alertDirty) { event.preventDefault(); void confirmAction("Discard this unsaved downtime entry?").then(ok => { if (ok) router.push(entryUrl); }); } }} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-600">Enter Shift Data <span aria-hidden="true" className="ml-2">&#8594;</span></Link>}</div></div>
    </section>
  </div>;
}
