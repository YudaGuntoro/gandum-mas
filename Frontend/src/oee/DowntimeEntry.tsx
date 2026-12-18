"use client";
import { confirmAction } from "@/components/common/ConfirmationHost";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useToast } from "@/context/ToastContext";
import { Button, ComponentCard, Field, Notice, SelectField, fieldClass, number, options, permissions, request, type Downtime, type Masters, type Row } from "./shared";

export type EntryMode = "manual" | "changeover" | "cleaning";
type Entry = { category: string; start: string; end: string; problem: string; machineState: string };
const emptyEntry: Entry = { category: "", start: "", end: "", problem: "", machineState: "" };
type Props = {
  mode?: EntryMode; row: Row; masters: Masters; events: Downtime[]; shiftStart: number; shiftEnd: number;
  excluded: { start: number; end: number }[]; ready: boolean;
  onSaved: () => void; onDirtyChange?: (dirty: boolean) => void; onBusyChange?: (busy: boolean) => void;
};

export default function DowntimeEntry({ mode = "manual", row, masters, events, shiftStart, shiftEnd, excluded, ready, onSaved, onDirtyChange, onBusyChange }: Props) {
  const id = useId(); const toast = useToast();
  const matchingTypes = masters.downtimeTypes.filter(item => mode === "manual" ? item.category === "UNPLANNED" : item.category === "PLANNED" && (mode === "changeover" ? /change.?over|setup/i : /clean|sanitation/i).test(item.name));
  const [entry, setEntry] = useState<Entry>(() => ({ ...emptyEntry, category: mode !== "manual" && matchingTypes.length === 1 ? String(matchingTypes[0].id) : "" }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const access = permissions();
  const editable = access.operate && ["DRAFT", "REJECTED"].includes(row.plan.status) && !row.plan.schedule?.offProduction;
  const dirty = !!entry.start || !!entry.end || !!entry.problem || !!entry.machineState || (mode === "manual" && !!entry.category);
  useEffect(() => {
    if (!dirty) return;
    const preventClose = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", preventClose);
    return () => window.removeEventListener("beforeunload", preventClose);
  }, [dirty]);
  const available = matchingTypes;
  const category = available.find(item => String(item.id) === entry.category);
  const start = Date.parse(entry.start), end = Date.parse(entry.end);
  const validTime = Number.isFinite(start) && Number.isFinite(end) && end > start;
  const duration = validTime ? (end - start) / 60000 : null;
  const overlapping = validTime && events.some(item => start < Date.parse(item.endAt) && end > Date.parse(item.startAt));
  const overlapsExcluded = validTime && excluded.some(item => start < item.end && end > item.start);
  const timeError = entry.start && entry.end ? !validTime ? "End must be after start." : start < shiftStart || end > shiftEnd ? "Keep downtime within the selected shift." : overlapping ? "This time overlaps a recorded event." : overlapsExcluded ? "This time overlaps a break or planned stop." : "" : "";
  const canSave = editable && ready && Number.isFinite(shiftStart) && Number.isFinite(shiftEnd) && !!category && !!entry.problem.trim() && entry.problem.trim().length <= 500 && validTime && !timeError && !busy;
  const matching = category ? events.filter(item => item.downtimeTypeId === category.id) : [];
  const categoryMinutes = matching.reduce((sum, item) => sum + (Date.parse(item.endAt) - Date.parse(item.startAt)) / 60000, 0);
  const disabled = !editable || busy || !ready;

  function update(key: keyof Entry, value: string) {
    const next = { ...entry, [key]: value };
    setEntry(next); setError(""); onDirtyChange?.(!!next.start || !!next.end || !!next.problem || !!next.machineState || (mode === "manual" && !!next.category));
  }
  async function clear() {
    if (dirty && !await confirmAction("Clear this unsaved downtime entry?")) return;
    setEntry({ ...emptyEntry, category: mode !== "manual" && available.length === 1 ? String(available[0].id) : "" }); setError(""); onDirtyChange?.(false);
  }
  async function save() {
    if (!canSave) return;
    setBusy(true); onBusyChange?.(true); setError("");
    try {
      await request(`/plans/${row.plan.id}/downtimes`, "POST", { downtimeTypeId: Number(entry.category), startAt: entry.start, endAt: entry.end, reason: entry.problem.trim(), machineState: entry.machineState || null });
      setEntry({ ...emptyEntry, category: mode !== "manual" && available.length === 1 ? String(available[0].id) : "" }); onDirtyChange?.(false); toast.success({ message: "Downtime saved. Awaiting supervisor verification." }); onSaved();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save downtime. Try again."); }
    finally { setBusy(false); onBusyChange?.(false); }
  }

  return <section aria-label="Downtime entry" className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
    <ComponentCard title={mode === "changeover" ? "Record Product Change Over" : mode === "cleaning" ? "Record Cleaning End Shift" : "Record Unplanned Downtime"} className="min-w-0 border-orange-200 dark:border-orange-900/60">
      
      {error && <Notice error>{error}</Notice>}
      {mode !== "manual" && <Notice>Record the actual time here. Scheduled interruptions already excluded from production time cannot be recorded again. This entry does not change the planned production time.</Notice>}
      {!editable && <Notice>{!access.operate ? "View only. An operator or supervisor can record downtime." : "This production report is locked."}</Notice>}
      {available.length === 0 && <Notice>No matching downtime category is configured.{access.manage ? <> <Link className="font-semibold underline" href="/configuration/downtime">Set up categories</Link></> : " Ask your supervisor to add a category."}</Notice>}
      <SelectField label="Downtime Category" value={entry.category} onChange={value => update("category", value)} options={options(available)} placeholder="Select a category" disabled={disabled} />
      <SelectField label="Machine State (optional)" value={entry.machineState} onChange={value => update("machineState", value)} options={[{ value: "IDLE", label: "Idle / Starved — waiting for start or material" }, { value: "HELD", label: "Held / Holding — process paused" }, { value: "STOPPED", label: "Stopped / Stopping — controlled stop" }, { value: "ABORTED", label: "Aborted / Aborting — emergency or severe failure" }]} placeholder="Select machine state" disabled={disabled} />
      <div><label htmlFor={`${id}-problem`} className="mb-1.5 block text-sm font-medium">Problem / Details</label><textarea id={`${id}-problem`} rows={4} maxLength={500} value={entry.problem} onChange={event => update("problem", event.target.value)} disabled={disabled} placeholder="What happened to the machine or production?" className={`${fieldClass} h-auto min-h-28 resize-y disabled:opacity-60`} /><div className="mt-1 text-right text-xs text-gray-500">{entry.problem.length}/500</div></div>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">{(["start", "end"] as const).map(key => <Field key={key} label={key === "start" ? "Downtime Start" : "Downtime End"} type="datetime-local" value={entry[key]} onChange={value => update(key, value)} disabled={disabled} />)}</div>
      {timeError && <Notice error>{timeError}</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-gray-50 p-4 dark:bg-gray-800/60"><div><p className="text-xs text-gray-500 dark:text-gray-400">Downtime Duration</p><p className="mt-1 text-2xl font-semibold tabular-nums">{number(duration)} <span className="text-sm font-normal">min</span></p></div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={clear} disabled={disabled || !dirty}>Clear</Button><Button size="sm" onClick={() => void save()} disabled={!canSave}>{busy ? "Saving…" : "Save Downtime"}</Button></div></div>
    </ComponentCard>
    <ComponentCard title="Downtime Category Details" className="min-w-0">
      {category ? <><div><span className="inline-flex rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700 dark:bg-orange-500/10 dark:text-orange-300">{category.category === "PLANNED" ? "Planned category" : "Unplanned Downtime"}</span><h3 className="mt-3 break-words text-xl font-semibold">{category.name}</h3></div><dl className="space-y-4 text-sm"><div><dt className="text-gray-500 dark:text-gray-400">OEE impact</dt><dd className="mt-1 font-medium">{category.countsForOee ? "Reduces run time after verification" : "Recorded only · does not reduce OEE run time"}</dd></div><div className="grid grid-cols-2 gap-4 border-t border-gray-100 pt-4 dark:border-gray-800"><div><dt className="text-gray-500 dark:text-gray-400">Events this shift</dt><dd className="mt-1 text-xl font-semibold">{matching.length}</dd></div><div><dt className="text-gray-500 dark:text-gray-400">Recorded minutes</dt><dd className="mt-1 text-xl font-semibold">{number(categoryMinutes)}</dd></div></div></dl></> : <p className="text-sm text-gray-500 dark:text-gray-400">Select a category to see its OEE impact and shift history.</p>}
      <div className="border-t border-gray-100 pt-4 text-sm dark:border-gray-800"><p className="text-gray-500 dark:text-gray-400">Shift window</p><p className="mt-1 font-medium">{Number.isFinite(shiftStart) && Number.isFinite(shiftEnd) ? `${new Date(shiftStart).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} – ${new Date(shiftEnd).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}` : "Unavailable"}</p></div>
    </ComponentCard>
  </section>;
}
