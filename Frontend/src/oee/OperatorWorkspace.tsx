"use client";
import { ActionButton } from "./ActionIcon";

import { useEffect, useState } from "react";
import Link from "next/link";
import DowntimeEntry from "./DowntimeEntry";
import { Button, ComponentCard, Notice, Records, number, permissions, request, useAction, type Downtime, type Masters, type Row } from "./shared";
import type { PlannedDowntime } from "./PlannedDowntimePage";

type BreakInterval = { name: string; startAt: string; endAt: string };
type Interval = { start: number; end: number; label: string; kind: "planned" | "break" | "unplanned" | "other"; pending?: boolean };
type OperatorData = { downs: Downtime[]; planned: PlannedDowntime[]; breaks: BreakInterval[] };
const colors = { planned: "bg-blue-500", break: "bg-amber-400", unplanned: "bg-rose-500", other: "bg-violet-500" };
const timeText = (timestamp: number) => new Date(timestamp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export default function OperatorWorkspace({ row, masters, refresh, onDirtyChange, onBusyChange }: { row: Row; masters: Masters; refresh: () => void; onDirtyChange?: (dirty: boolean) => void; onBusyChange?: (busy: boolean) => void }) {
  const action = useAction();
  const access = permissions();
  const locked = !["DRAFT", "REJECTED"].includes(row.plan.status) || !!row.plan.schedule?.offProduction;
  const [data, setData] = useState<OperatorData | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [entryDirty, setEntryDirty] = useState(false);
  const [entryBusy, setEntryBusy] = useState(false);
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
    ...(data?.planned ?? []).map(item => ({ start: Date.parse(item.startAt), end: Date.parse(item.endAt), label: `Planned: ${categories.get(item.downtimeTypeId)?.name ?? "Downtime"}`, kind: "planned" as const })),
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
  const busy = entryBusy || action.busy;
  const changeDirty = (value: boolean) => { setEntryDirty(value); onDirtyChange?.(value); };
  const changeBusy = (value: boolean) => { setEntryBusy(value); onBusyChange?.(value); };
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
      <div role="status"><p className="text-xs font-semibold uppercase tracking-wide opacity-80">Shift Status</p><p className="mt-1 text-xl font-bold uppercase tracking-wide">{row.plan.schedule?.offProduction ? "OFF Production" : row.plan.productionCompletedAt ? "Production finished" : overdue ? "Overdue" : "Production not finished"}</p>{overdue && <p className="mt-1 text-sm">Planned shift ended {new Date(shiftEnd).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}. Production has not been marked finished.</p>}</div>
      <div className="flex flex-wrap gap-3">{access.operate && !locked && !row.plan.productionCompletedAt && <Button size="sm" variant="outline" disabled={busy || entryDirty} onClick={() => void finishProduction()}>Finish Production</Button>}{row.plan.productionCompletedAt && <Link aria-disabled={busy || entryDirty} onClick={event => { if (busy || (entryDirty && !window.confirm("Discard this unsaved downtime entry?"))) event.preventDefault(); }} className="inline-flex min-h-11 items-center rounded-lg border border-brand-300 px-4 py-2.5 text-sm font-medium text-brand-600 hover:bg-brand-50 dark:border-brand-800 dark:text-brand-300" href={`/quality?plan=${row.plan.id}`}>{["DRAFT", "REJECTED"].includes(row.plan.status) ? "Enter Results" : "View Results"} →</Link>}</div>
    </div>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[
      { label: "Planned Production", value: number(row.plan.plannedMinutes), unit: "min" },
      { label: "Unplanned Downtime", value: data ? number(verifiedUpdt) : "—", unit: "verified min" },
      { label: "Awaiting Verification", value: data ? number(pending) : "—", unit: "events" },
      { label: "Break / Planned Stop", value: data ? `${noBreakSnapshot ? "—" : number(breakTotal)} / ${number(pdt)}` : "—", unit: "min" },
    ].map(item => <div key={item.label} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"><p className="text-xs text-gray-500 dark:text-gray-400">{item.label}</p><p className="mt-2 text-xl font-semibold tabular-nums">{item.value} <span className="text-xs font-normal text-gray-500 dark:text-gray-400">{item.unit}</span></p></div>)}</div>
    <DowntimeEntry row={row} masters={masters} events={data?.downs ?? []} shiftStart={shiftStart} shiftEnd={shiftEnd} excluded={intervals.filter(item => item.kind === "planned" || item.kind === "break")} ready={!!data && !error && !action.busy} onSaved={reload} onDirtyChange={changeDirty} onBusyChange={changeBusy} />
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
    <details className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"><summary className="cursor-pointer text-sm font-semibold text-brand-600 dark:text-brand-300">Shift Timeline</summary><div className="mt-4">
    <ComponentCard title="Recorded Events" desc="Recorded events only.">
      {!data && !error ? <p className="py-8 text-center text-sm text-gray-500">Loading timeline…</p> : !data || !shiftValid ? <p className="py-8 text-center text-sm text-gray-500">Timeline unavailable for this shift.</p> : <div className="space-y-4">
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-600 dark:text-gray-300">{[{ label: "No event recorded", color: "bg-gray-300 dark:bg-gray-600" }, { label: "Planned", color: colors.planned }, { label: "Unplanned", color: colors.unplanned }, { label: "Break", color: colors.break }, { label: "Other recorded", color: colors.other }].map(item => <span key={item.label} className="flex items-center gap-2"><span className={`size-2.5 rounded-full ${item.color}`} />{item.label}</span>)}<span>Striped = awaiting verification</span></div>
        <div className="flex h-12 overflow-hidden rounded-lg bg-gray-200 dark:bg-gray-700" role="img" aria-label={`Timeline from ${timeText(shiftStart)} to ${timeText(shiftEnd)}; details follow below`}>{segments.map(segment => { const top = segment.active[0]; const title = segment.active.length ? segment.active.map(item => item.label).join(" / ") : "No event recorded"; return <div key={segment.start} title={`${timeText(segment.start)}–${timeText(segment.end)}: ${title}`} className={top ? colors[top.kind] : "bg-gray-300 dark:bg-gray-600"} style={{ width: `${(segment.end - segment.start) / (shiftEnd - shiftStart) * 100}%`, ...(top?.pending ? { backgroundImage: "repeating-linear-gradient(135deg, transparent, transparent 5px, rgba(255,255,255,.35) 5px, rgba(255,255,255,.35) 9px)" } : {}) }} />; })}</div>
        <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400">{[0, .25, .5, .75, 1].map(part => <span key={part}>{timeText(shiftStart + (shiftEnd - shiftStart) * part)}{part === 1 && new Date(shiftEnd).getDate() !== new Date(shiftStart).getDate() ? " +1 day" : ""}</span>)}</div>
        <p className="text-xs leading-5 text-gray-500">Overlapping breaks and planned stops are excluded once from production time.</p>
        {intervals.length > 0 && <details className="text-sm text-gray-600 dark:text-gray-300"><summary className="cursor-pointer font-medium text-brand-600 dark:text-brand-300">View timeline event details</summary><ul className="mt-3 space-y-2">{[...intervals].sort((a, b) => a.start - b.start).map((item, index) => <li key={`${item.start}-${index}`} className="flex flex-wrap gap-x-3 gap-y-1"><span className="tabular-nums">{new Date(item.start).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} – {new Date(item.end).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span><span>{item.label}</span></li>)}</ul></details>}
        {noBreakSnapshot && <Notice>Break times were not saved for this older plan, so its break cannot be shown on the timeline.</Notice>}
      </div>}
    </ComponentCard>
    </div></details>
  </div>;
}
