"use client";
import ClearIcon from "@/components/common/ClearIcon";
import Image from "next/image";
import { getApiBaseUrl } from "@/lib/api";
import { confirmAction } from "@/components/common/ConfirmationHost";
import { useEffect, useState } from "react";
import { ActionButton } from "./ActionIcon";
import { useRouter } from "next/navigation";
import Link from "next/link";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PlannedDowntimePage, { type PlannedDowntime } from "./PlannedDowntimePage";
import ProductionPlanImport from "./ProductionPlanImport";
import { ComponentCard, Button, Field, SelectField, DateField, Notice, Records, PlanLink, baseColumns, machineName, request, useAction, useReport, permissions, options, machinesForLocation, number, localDate, responseError, type Row } from "./shared";

type NewDowntime = { type: string; start: string; end: string; reason: string };

export default function PlannerPage({ section = "production", form = false, initialDate, initialRow }: { section?: "production" | "downtime"; form?: boolean; initialDate?: string; initialRow?: Row }) {
  const router = useRouter();
  const report = useReport(); const action = useAction(); const allowed = permissions().manage;
  const [editing] = useState<number | null>(initialRow?.plan.id ?? null);
  const open = form; const [saveError, setSaveError] = useState("");
  const [plannedState, setPlannedState] = useState<{ key: string; rows: PlannedDowntime[]; error: string }>({ key: "", rows: [], error: "" }); const [plannedVersion, setPlannedVersion] = useState(0);
  const [date, setDate] = useState(() => initialRow?.plan.date.slice(0, 10) || initialDate || localDate()); const [machine, setMachine] = useState(initialRow ? String(initialRow.plan.machineId) : ""); const [shift, setShift] = useState(initialRow ? String(initialRow.plan.shiftId) : ""); const [product, setProduct] = useState(initialRow ? String(initialRow.plan.productId) : "");
  const [location, setLocation] = useState("");
  const [newDowntimes, setNewDowntimes] = useState<NewDowntime[]>([]);
  const [productionOrder, setProductionOrder] = useState(initialRow?.plan.schedule?.productionOrder ?? "");
  const [off, setOff] = useState(!!initialRow?.plan.schedule?.offProduction); const [reason, setReason] = useState(initialRow?.plan.schedule?.reason ?? ""); const [batch, setBatch] = useState(initialRow?.plan.schedule?.batchNumber ?? ""); const [lot, setLot] = useState(initialRow?.plan.schedule?.lotNumber ?? "");
  const preset = report.masters.shifts.find(x => String(x.id) === shift); const selectedProduct = report.masters.products.find(x => String(x.id) === product);
  const time = (value = "00:00") => { const [h, m] = value.split(":").map(Number); return h * 60 + m; };
  const gross = preset ? ((time(preset.endTime) - time(preset.startTime) + 1440) % 1440 || 1440) : 0;
  const plannedKey = open && date ? `${date}/${machine}/${plannedVersion}` : "";
  useEffect(() => {
    if (!plannedKey) return;
    const controller = new AbortController(); const params = new URLSearchParams({ date });
    if (machine) params.set("machineId", machine);
    request<PlannedDowntime[]>(`/planned-downtimes?${params}`, "GET", undefined, controller.signal).then(rows => setPlannedState({ key: plannedKey, rows, error: "" })).catch(e => { if (!controller.signal.aborted) setPlannedState({ key: plannedKey, rows: [], error: e.message }); });
    return () => controller.abort();
  }, [plannedKey, date, machine]);
  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setPlannedVersion(value => value + 1), 15000);
    return () => window.clearInterval(timer);
  }, [open]);
  const schedulesLoaded = !!plannedKey && plannedState.key === plannedKey;
  const visibleSchedules = schedulesLoaded ? plannedState.rows.filter(row => (!shift || String(row.shiftId) === shift) && (!location || (location === "unassigned" ? !report.masters.machines.find(item => item.id === row.machineId)?.locationId : String(report.masters.machines.find(item => item.id === row.machineId)?.locationId) === location))) : [];
  const plannedReady = schedulesLoaded && !!machine && !!shift;
  const plannedRows = plannedReady ? visibleSchedules : [];
  const shiftStart = new Date(`${date}T${(preset?.startTime || "00:00").slice(0, 5)}:00`);
  const shiftBreaks = preset?.useBreakSchedules ? report.masters.breakSchedules.filter(item => report.masters.shiftBreaks.some(link => link.shiftId === preset.id && link.breakScheduleId === item.id)) : [];
  const intervals = shiftBreaks.map(item => { let startAt = new Date(`${date}T${item.startTime?.slice(0, 5)}:00`).getTime(); if (startAt < shiftStart.getTime()) startAt += 86400000; let endAt = new Date(`${date}T${item.endTime?.slice(0, 5)}:00`).getTime(); while (endAt <= startAt) endAt += 86400000; return { startAt, endAt }; });
  if (!preset?.useBreakSchedules && preset?.breakStartTime && (preset.breakMinutes ?? 0) > 0) { let startAt = new Date(`${date}T${preset.breakStartTime.slice(0, 5)}:00`).getTime(); if (startAt < shiftStart.getTime()) startAt += 86400000; intervals.push({ startAt, endAt: startAt + (preset.breakMinutes ?? 0) * 60000 }); }
  const breakMinutes = intervals.reduce((sum, item) => sum + (item.endAt - item.startAt) / 60000, 0);
  const draftRows = newDowntimes.filter(row => row.start && row.end && row.end > row.start).map(row => ({ startAt: row.start, endAt: row.end }));
  const allIntervals = [...plannedRows, ...draftRows];
  const shiftEnd = shiftStart.getTime() + gross * 60000;
  const localDateTime = (value: number) => { const d = new Date(value); const pad = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const windowStart = preset && date ? localDateTime(shiftStart.getTime()) : undefined;
  const windowEnd = preset && date ? localDateTime(shiftEnd) : undefined;
  const invalidDowntime = newDowntimes.some(row => !row.type || !row.reason.trim() || row.reason.length > 500 || !row.start || !row.end || row.end <= row.start || Date.parse(row.start) < shiftStart.getTime() || Date.parse(row.end) > shiftEnd)
    || allIntervals.some((row, index) => allIntervals.some((other, otherIndex) => index < otherIndex && Date.parse(row.startAt) < Date.parse(other.endAt) && Date.parse(row.endAt) > Date.parse(other.startAt)));
  const updateDowntime = (index: number, patch: Partial<NewDowntime>) => setNewDowntimes(rows => rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  const plannedMinutes = allIntervals.reduce((sum, row) => sum + (Date.parse(row.endAt) - Date.parse(row.startAt)) / 60000, 0);
  const overlapMinutes = allIntervals.reduce((sum, row) => sum + intervals.reduce((total, item) => total + Math.max(0, Math.min(Date.parse(row.endAt), item.endAt) - Math.max(Date.parse(row.startAt), item.startAt)) / 60000, 0), 0);
  const excluded = breakMinutes + plannedMinutes - overlapMinutes;
  const net = off ? 0 : Math.max(0, gross - excluded);
  async function save() { await request(editing === null ? "/workflow/plans" : `/workflow/plans/${editing}`, editing === null ? "POST" : "PUT", { date, machineId: Number(machine), shiftId: Number(shift), productId: Number(product), excludedMinutes: 0, usePlannedDowntime: true, offProduction: off, reason, batchNumber: batch, lotNumber: off ? "" : lot, productionOrder: off ? "" : productionOrder, plannedDowntimes: off ? [] : newDowntimes.map(row => ({ downtimeTypeId: Number(row.type), startAt: row.start, endAt: row.end, reason: row.reason })) }); report.refresh(); }
  function close() { if (!action.busy) router.push("/planner"); }
  async function savePlan() {
    setSaveError("");
    await action.run(async () => {
      try { await save(); router.push("/planner"); }
      catch (error) { setSaveError(error instanceof Error ? error.message : "Unable to save shift plan."); throw error; }
    });
  }
  function editPlan(row: Row) { router.push(`/planner/form?edit=${row.plan.id}&date=${row.plan.date.slice(0, 10)}`); }
  async function deletePlan(row: Row) {
    if (!await confirmAction(`Delete the production plan for ${row.machine}, ${row.shift}, ${row.plan.date.slice(0, 10)}? Planned downtime will remain in Downtime Schedule.`)) return;
    await action.run(async () => { await request(`/workflow/plans/${row.plan.id}`, "DELETE"); report.refresh(); }, "Production plan deleted.");
  }
  async function exportPlans() {
    await action.run(async () => {
      const response = await fetch(`${getApiBaseUrl()}/api/oee/workflow/plans/export?${report.query}`, { credentials: "include", headers: { "X-Requested-With": "XMLHttpRequest" } });
      if (!response.ok) throw new Error(await responseError(response));
      const url = URL.createObjectURL(await response.blob()); const link = document.createElement("a");
      link.href = url; link.download = "production-plans.xlsx"; document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "");
  }
  function changeDate(value: string) {
    if (value !== report.filters.from) report.update("from", value);
    if (value !== report.filters.to) report.update("to", value);
  }
  return <div className="min-w-0 space-y-5 text-gray-800 dark:text-white/90">
    {form ? <PageBreadcrumb pageTitle={editing === null ? "Add shift plan" : "Edit shift plan"} parentTitle="Production Schedule" parentHref="/planner" /> : <PageBreadcrumb pageTitle={section === "production" ? "Production Schedule" : "Downtime Schedule"} />}
    {action.notice}{report.error && <Notice error>{report.error}</Notice>}
    {!allowed && <Notice>Shift planning requires an administrator or supervisor.</Notice>}
    {section === "downtime" && <PlannedDowntimePage masters={report.masters} refresh={() => setPlannedVersion(v => v + 1)} />}
    {form && allowed && <div className="space-y-5">
      {saveError && <Notice error>{saveError}</Notice>}
      {editing !== null && <p className="text-sm text-gray-500">Only draft plans without production results or recorded downtime can be edited. Existing planned downtime remains on its original shift if the plan is moved.</p>}
      <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
      <ComponentCard title="Production schedule" desc="Shifts crossing midnight continue into the following day."><div className="grid gap-4 sm:grid-cols-2"><DateField label="Date" value={date} onChange={value => { setDate(value); setNewDowntimes(rows => rows.map(row => ({ ...row, start: "", end: "" }))); }} /><SelectField label="Location" value={location} onChange={value => { setLocation(value); setMachine(""); }} placeholder="All locations" options={[{ value: "unassigned", label: "Not assigned" }, ...options(report.masters.locations)]} /><SelectField label="Machine / line" value={machine} onChange={setMachine} options={options(report.masters.machines.filter(item => !location || (location === "unassigned" ? !item.locationId : String(item.locationId) === location)))} /><SelectField label="Shift" value={shift} onChange={value => { setShift(value); setNewDowntimes(rows => rows.map(row => ({ ...row, start: "", end: "" }))); }} options={options(report.masters.shifts)} /><SelectField label="Product" value={product} onChange={setProduct} options={options(report.masters.products)} /></div>
        <fieldset><legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">Production mode</legend><div className="inline-flex w-full rounded-xl bg-gray-100 p-1 dark:bg-gray-800 sm:w-auto" role="group" aria-label="Production mode">{[{ value: false, label: "Plan Production" }, { value: true, label: "OFF Production" }].map(item => <button key={item.label} type="button" aria-pressed={off === item.value} onClick={() => { if (off !== item.value) setReason(""); setOff(item.value); }} className={`min-h-11 flex-1 rounded-lg px-5 py-2.5 text-sm font-semibold transition sm:flex-none ${off === item.value ? "bg-white text-brand-700 shadow-sm ring-1 ring-gray-200 dark:bg-gray-700 dark:text-brand-300 dark:ring-gray-600" : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"}`}>{item.label}</button>)}</div></fieldset>
        {off ? <fieldset><legend className="mb-1 text-sm font-semibold text-gray-800 dark:text-gray-200">Off-production classification</legend><p className="mb-3 text-sm text-gray-500 dark:text-gray-400">Select the reason this shift will not run.</p><div className="grid gap-3 sm:grid-cols-3">{[{ value: "Holiday", label: "Public Holiday", detail: "Scheduled holiday", icon: "\u25a3" }, { value: "Planned maintenance", label: "Plan Maintenance", detail: "Scheduled maintenance", icon: "\u2699" }, { value: "PPIC plan", label: "Plan PPIC", detail: "Production planning", icon: "\u2630" }].map(item => <label key={item.value} className={`relative flex min-h-24 cursor-pointer items-start gap-3 rounded-xl border p-4 text-left transition focus-within:ring-2 focus-within:ring-brand-500/30 ${reason === item.value ? "border-brand-500 bg-brand-50/70 shadow-sm dark:bg-brand-500/10" : "border-gray-200 bg-white hover:border-brand-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:hover:bg-gray-800"}`}><input type="radio" name="off-production-classification" value={item.value} checked={reason === item.value} onChange={() => setReason(item.value)} className="sr-only" /><span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg ${reason === item.value ? "bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300" : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"}`}>{item.icon}</span><span className="min-w-0 pt-0.5"><span className="block text-sm font-semibold text-gray-800 dark:text-gray-100">{item.label}</span><span className="mt-1 block text-xs leading-5 text-gray-500 dark:text-gray-400">{item.detail}</span></span>{reason === item.value && <span aria-hidden="true" className="absolute right-3 top-2 text-brand-600">&#10003;</span>}</label>)}</div>{reason && !["Holiday", "Planned maintenance", "PPIC plan"].includes(reason) && <p className="mt-2 text-sm text-gray-500">Current saved classification: {reason}. Select a card to change it.</p>}</fieldset> : <div className="grid gap-4 sm:grid-cols-2"><Field label="POR / Production Order (optional)" value={productionOrder} onChange={setProductionOrder} /><Field label="Lot Number (optional)" value={lot} onChange={setLot} /><Field label="Batch (optional)" value={batch} onChange={setBatch} /></div>}
        {!off && <Field label="Exclusion details / notes" value={reason} onChange={setReason} />}
        {!off && <p className="text-sm text-gray-500">Break and downtime plans are deducted automatically. Overlapping time is counted once.</p>}
        {!off && preset && !preset.useBreakSchedules && (preset.breakMinutes ?? 0) > 0 && !preset.breakStartTime && <Notice error>Set the break start time or select break schedules in Configuration → Shift presets before creating this plan.</Notice>}
        {!off && schedulesLoaded && plannedState.error && <Notice error>{plannedState.error}</Notice>}
        {!off && <div className="space-y-3 rounded-xl bg-gray-50 p-4 dark:bg-gray-800/50">
          <div className="flex items-center justify-between gap-3"><h3 className="text-xs font-semibold uppercase tracking-wide text-gray-700 dark:text-gray-300">Planned Downtime</h3><button type="button" aria-label="Add planned downtime" title="Add planned downtime" disabled={action.busy || newDowntimes.length >= 50} onClick={() => setNewDowntimes(rows => [...rows, { type: "", start: "", end: "", reason: "" }])} className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-500 text-xl text-white hover:bg-brand-600 disabled:opacity-50">+</button></div>
          {!preset && <div className="space-y-3"><p className="text-sm text-gray-500">Default interruptions by shift. Select a shift to apply its schedule to this plan.</p>{report.masters.shifts.map(item => {
            const defaults = item.useBreakSchedules ? report.masters.breakSchedules.filter(entry => report.masters.shiftBreaks.some(link => link.shiftId === item.id && link.breakScheduleId === entry.id)) : [];
            return <div key={item.id} className="rounded-lg border border-gray-200 bg-white p-3 text-sm dark:border-gray-700 dark:bg-gray-900"><p className="font-semibold">{item.name} <span className="font-normal text-gray-500">({item.startTime?.slice(0, 5)} - {item.endTime?.slice(0, 5)})</span></p>{defaults.length ? <ul className="mt-2 space-y-1 text-gray-600 dark:text-gray-400">{defaults.map(entry => <li key={entry.id}>{entry.name}: {entry.startTime?.slice(0, 5)} - {entry.endTime?.slice(0, 5)}</li>)}</ul> : item.breakStartTime && (item.breakMinutes ?? 0) > 0 ? <p className="mt-1 text-gray-500">Break: {item.breakStartTime.slice(0, 5)} - {number(item.breakMinutes)} min</p> : <p className="mt-1 text-gray-500">No default interruptions.</p>}</div>;
          })}{!report.loading && report.masters.shifts.length === 0 && <p className="text-sm text-gray-500">No shifts configured.</p>}</div>}
          {preset && intervals.map((interval, index) => <InterruptionRow key={shiftBreaks[index]?.id ?? "legacy-break"} name={shiftBreaks[index]?.name ?? "Shift break"} source="Default interruption" tone={index % 3} start={interval.startAt} end={interval.endAt} />)}
          {preset && intervals.length === 0 && <p className="text-sm text-gray-500">No defaults are assigned to this shift. <Link href="/configuration/presets" className="text-brand-600 underline">Configure shift defaults</Link></p>}
          <div className="space-y-2 border-t border-gray-200 pt-3 dark:border-gray-700">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Scheduled machine downtime</p>
            <p className="text-xs text-gray-500">{machine && shift ? "Scheduled for this date, machine and shift." : "Showing schedules for the selected date. Select a machine and shift to apply the matching entries."} Updates are checked every 15 seconds.</p>
            {!schedulesLoaded && date && <p className="text-sm text-gray-500">Loading downtime schedules...</p>}
            {schedulesLoaded && !plannedState.error && visibleSchedules.length === 0 && <p className="text-sm text-gray-500">No downtime schedules match the current selection.</p>}
            {visibleSchedules.map((row, index) => <InterruptionRow key={row.id} name={report.masters.downtimeTypes.find(x => x.id === row.downtimeTypeId)?.name ?? "Planned downtime"} source={`${machineName(report.masters, row.machineId)} | ${report.masters.shifts.find(item => item.id === row.shiftId)?.name ?? "Shift"}${row.reason ? ` | ${row.reason}` : ""}${row.createdBy ? ` | Scheduled by ${row.createdBy}` : ""}`} tone={(intervals.length + index) % 3} start={Date.parse(row.startAt)} end={Date.parse(row.endAt)} />)}
          </div>
          {!report.masters.downtimeTypes.some(item => item.category === "PLANNED") && <Notice>Configure a planned downtime type in Configuration / Downtime types.</Notice>}
          {newDowntimes.map((row, index) => <div key={index} className="space-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700"><div className="flex items-center justify-between"><span className="text-sm font-medium">Downtime {index + 1}</span><button type="button" className="text-sm text-red-600 underline" disabled={action.busy} onClick={() => setNewDowntimes(rows => rows.filter((_, i) => i !== index))}>Remove</button></div><div className="grid gap-4 sm:grid-cols-2"><SelectField label="Planned downtime type" value={row.type} onChange={value => updateDowntime(index, { type: value })} options={options(report.masters.downtimeTypes.filter(item => item.category === "PLANNED"))} /><Field label="Reason" value={row.reason} onChange={value => updateDowntime(index, { reason: value })} /><Field label="Start" type="datetime-local" value={row.start} onChange={value => updateDowntime(index, { start: value })} disabled={!windowStart || !windowEnd} min={windowStart} max={windowEnd} step={60} /><Field label="End" type="datetime-local" value={row.end} onChange={value => updateDowntime(index, { end: value })} disabled={!windowStart || !windowEnd} min={windowStart} max={windowEnd} step={60} /></div></div>)}
          {newDowntimes.length > 0 && <p className="text-sm text-gray-500">{windowStart && windowEnd ? `Shift window: ${windowStart.replace("T", " ")} - ${windowEnd.replace("T", " ")}` : "Select a date and shift to choose downtime times."}</p>}
          {newDowntimes.length > 0 && invalidDowntime && <p className="text-sm text-gray-500">Complete each entry with a reason and a time within the shift. Downtime entries cannot overlap.</p>}
        </div>}
        <div className="flex flex-col-reverse gap-3 border-t border-gray-100 pt-5 dark:border-gray-800 sm:flex-row sm:justify-end"><Button size="sm" variant="outline" disabled={action.busy} onClick={close}>Cancel</Button><Button size="sm" disabled={action.busy || !date || !machine || !shift || !product || (off && !reason) || (!off && (!plannedReady || !!plannedState.error || (!preset?.useBreakSchedules && (preset?.breakMinutes ?? 0) > 0 && !preset?.breakStartTime) || invalidDowntime || excluded >= gross))} onClick={() => void savePlan()}>{action.busy ? "Saving..." : editing === null ? "Save shift plan" : "Update shift plan"}</Button></div>
      </ComponentCard>
      <ComponentCard title="Plan summary"><dl className="space-y-4 text-sm">{[["Shift hours", preset ? `${preset.startTime} – ${preset.endTime}` : "—"], ["Shift duration", `${number(gross)} minutes`], ["Break", `${number(breakMinutes)} minutes`], ["Planned downtime", plannedReady ? `${number(plannedMinutes)} minutes` : "—"], ["Overlap with break", plannedReady ? `${number(overlapMinutes)} minutes` : "—"], ["Excluded time", off ? `${number(gross)} minutes` : plannedReady ? `${number(excluded)} minutes` : "—"], ["Planned Production Time", off ? "0 minutes" : plannedReady ? `${number(net)} minutes` : "—"], ["Theoretical target", plannedReady && selectedProduct?.idealCycleSeconds ? `${number(net * 60 / selectedProduct.idealCycleSeconds)} ${selectedProduct.unit}` : "—"], ["Mode", off ? "OFF Production" : "Production"]].map(([key, value]) => <div key={key} className="flex justify-between gap-4 border-b border-gray-100 pb-3 dark:border-gray-800"><dt className="text-gray-500">{key}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl></ComponentCard>
      </div></div>
    }
    {!form && section === "production" && <Records title="Production Schedule" rows={report.rows} loading={report.loading} initialLimit={50} showSearch={false}
      actions={<>{allowed && <Button size="sm" className="h-10" onClick={() => router.push("/planner/form")}>+ Add Plan</Button>}</>}
      toolbarRight={<>{allowed && <ProductionPlanImport masters={report.masters} onImported={report.refresh} disabled={report.loading || !!report.error} />}<Button size="sm" variant="outline" className="h-10 !bg-white !text-brand-700 !ring-brand-300 hover:!bg-brand-50 dark:!bg-gray-900 dark:!text-brand-300 dark:!ring-brand-700 dark:hover:!bg-gray-800" disabled={report.loading || !!report.error} onClick={() => void exportPlans()}><Image src="/images/file-actions/export-xlsx.png" alt="" width={24} height={24} className="h-6 w-6 object-contain" />Download</Button><label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">Location<select aria-label="Filter location" className="h-10 rounded-lg border border-gray-300 bg-transparent px-3 text-sm dark:border-gray-700 dark:bg-gray-900" value={report.filters.locationId} onChange={e => report.update("locationId", e.target.value)}><option value="">All</option><option value="0">Not assigned</option>{report.masters.locations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">Machine / line<select aria-label="Machine / line" className="h-10 rounded-lg border border-gray-300 bg-transparent px-3 text-sm dark:border-gray-700 dark:bg-gray-900" value={report.filters.machineId} onChange={e => { if (e.target.value !== report.filters.machineId) report.update("machineId", e.target.value); }}><option value="">All</option>{machinesForLocation(report.masters, report.filters.locationId).map(item => <option key={item.id} value={item.id}>{item.locationName ? `${item.locationName} - ${item.name}` : item.name}</option>)}</select></label><DateField label="Date" value={report.filters.from} onChange={changeDate} inline />{(report.filters.locationId || report.filters.machineId || report.filters.from) && <button type="button" aria-label="Clear filters" className="rounded-lg px-3 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800" onClick={() => { if (report.filters.locationId) report.update("locationId", ""); else if (report.filters.machineId) report.update("machineId", ""); changeDate(""); }}><ClearIcon /></button>}</>}
      columns={[...baseColumns(report.masters).filter(column => column.key !== "status"), { key: "por", header: "POR", accessor: r => r.plan.schedule?.productionOrder || "-" }, { key: "lot", header: "Lot Number", accessor: r => r.plan.schedule?.lotNumber || "-" }, { key: "mode", header: "Mode", accessor: r => r.plan.schedule?.offProduction ? "OFF Production" : "Production" }, { key: "minutes", header: "PPT (minutes)", accessor: r => number(r.plan.plannedMinutes) }, { key: "action", header: "Actions", align: "center", accessor: r => <div className="flex items-center justify-center gap-1"><PlanLink row={r} path="/operator" />{allowed && <><ActionButton kind="edit" label="Edit plan" disabled={action.busy} onClick={() => editPlan(r)} /><ActionButton kind="delete" label="Delete plan" disabled={action.busy} onClick={() => void deletePlan(r)} /></>}</div> }]} />}
  </div>;
}

function InterruptionRow({ name, source, start, end, tone }: { name: string; source: string; start: number; end: number; tone: number }) {
  const formatTime = (value: number) => new Date(value).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const palettes = [
    { card: "border-l-orange-400", icon: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300", duration: "text-orange-700 dark:text-orange-300" },
    { card: "border-l-sky-400", icon: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300", duration: "text-sky-700 dark:text-sky-300" },
    { card: "border-l-emerald-400", icon: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300", duration: "text-emerald-700 dark:text-emerald-300" },
  ];
  const color = palettes[tone % palettes.length];
  return <div className={`flex items-center gap-3 rounded-lg border border-gray-100 border-l-4 ${color.card} bg-white px-4 py-3 shadow-sm dark:border-gray-700 dark:bg-gray-900`}><span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${color.icon}`}>&#9679;</span><div className="min-w-0 flex-1"><p className="font-semibold text-gray-800 dark:text-white/90">{name}</p><p className="text-xs text-gray-500 dark:text-gray-400">{formatTime(start)} - {formatTime(end)} <span aria-hidden="true">&#183;</span> {source}</p></div><p className={`whitespace-nowrap font-semibold tabular-nums ${color.duration}`}>{number((end - start) / 60000)} <span className="text-xs font-normal text-gray-500 dark:text-gray-400">min</span></p></div>;
}
