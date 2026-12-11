"use client";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import PlannedDowntimePage, { type PlannedDowntime } from "./PlannedDowntimePage";
import ProductionPlanImport from "./ProductionPlanImport";
import { ComponentCard, Button, Page, Field, SelectField, DateField, Notice, Records, PlanLink, baseColumns, request, useAction, useReport, permissions, options, number, localDate } from "./shared";

export default function PlannerPage({ section = "production", initialOpen = false, initialDate }: { section?: "production" | "downtime"; initialOpen?: boolean; initialDate?: string }) {
  const report = useReport(); const action = useAction(); const allowed = permissions().manage;
  const [open, setOpen] = useState(initialOpen); const [saveError, setSaveError] = useState("");
  const [plannedState, setPlannedState] = useState<{ key: string; rows: PlannedDowntime[]; error: string }>({ key: "", rows: [], error: "" }); const [plannedVersion, setPlannedVersion] = useState(0);
  const [date, setDate] = useState(() => initialDate || localDate()); const [machine, setMachine] = useState(""); const [shift, setShift] = useState(""); const [product, setProduct] = useState("");
  const [off, setOff] = useState(false); const [reason, setReason] = useState(""); const [batch, setBatch] = useState(""); const [lot, setLot] = useState("");
  const preset = report.masters.shifts.find(x => String(x.id) === shift); const selectedProduct = report.masters.products.find(x => String(x.id) === product);
  const time = (value = "00:00") => { const [h, m] = value.split(":").map(Number); return h * 60 + m; };
  const gross = preset ? ((time(preset.endTime) - time(preset.startTime) + 1440) % 1440 || 1440) : 0;
  const plannedKey = open && date && machine && shift ? `${date}/${machine}/${shift}/${plannedVersion}` : "";
  useEffect(() => {
    if (!plannedKey) return;
    const controller = new AbortController();
    request<PlannedDowntime[]>(`/planned-downtimes?${new URLSearchParams({ date, machineId: machine })}`, "GET", undefined, controller.signal).then(rows => setPlannedState({ key: plannedKey, rows: rows.filter(row => String(row.shiftId) === shift), error: "" })).catch(e => { if (!controller.signal.aborted) setPlannedState({ key: plannedKey, rows: [], error: e.message }); });
    return () => controller.abort();
  }, [plannedKey, date, machine, shift]);
  const plannedReady = !!plannedKey && plannedState.key === plannedKey;
  const plannedRows = plannedReady ? plannedState.rows : [];
  const shiftStart = new Date(`${date}T${(preset?.startTime || "00:00").slice(0, 5)}:00`);
  const shiftBreaks = preset?.useBreakSchedules ? report.masters.breakSchedules.filter(item => report.masters.shiftBreaks.some(link => link.shiftId === preset.id && link.breakScheduleId === item.id)) : [];
  const intervals = shiftBreaks.map(item => { let startAt = new Date(`${date}T${item.startTime?.slice(0, 5)}:00`).getTime(); if (startAt < shiftStart.getTime()) startAt += 86400000; let endAt = new Date(`${date}T${item.endTime?.slice(0, 5)}:00`).getTime(); while (endAt <= startAt) endAt += 86400000; return { startAt, endAt }; });
  if (!preset?.useBreakSchedules && preset?.breakStartTime && (preset.breakMinutes ?? 0) > 0) { let startAt = new Date(`${date}T${preset.breakStartTime.slice(0, 5)}:00`).getTime(); if (startAt < shiftStart.getTime()) startAt += 86400000; intervals.push({ startAt, endAt: startAt + (preset.breakMinutes ?? 0) * 60000 }); }
  const breakMinutes = intervals.reduce((sum, item) => sum + (item.endAt - item.startAt) / 60000, 0);
  const plannedMinutes = plannedRows.reduce((sum, row) => sum + (Date.parse(row.endAt) - Date.parse(row.startAt)) / 60000, 0);
  const overlapMinutes = plannedRows.reduce((sum, row) => sum + intervals.reduce((total, item) => total + Math.max(0, Math.min(Date.parse(row.endAt), item.endAt) - Math.max(Date.parse(row.startAt), item.startAt)) / 60000, 0), 0);
  const excluded = breakMinutes + plannedMinutes - overlapMinutes;
  const net = off ? 0 : Math.max(0, gross - excluded);
  async function save() { await request("/workflow/plans", "POST", { date, machineId: Number(machine), shiftId: Number(shift), productId: Number(product), excludedMinutes: 0, usePlannedDowntime: true, offProduction: off, reason, batchNumber: batch, lotNumber: off ? "" : lot }); report.refresh(); }
  function close() { if (!action.busy) setOpen(false); }
  async function savePlan() {
    setSaveError("");
    await action.run(async () => {
      try { await save(); setOpen(false); setLot(""); setBatch(""); }
      catch (error) { setSaveError(error instanceof Error ? error.message : "Unable to save shift plan."); throw error; }
    });
  }
  function exportPlans() {
    const headers = ["Date", "Machine / line", "Shift", "Product", "Mode", "Reason", "Batch", "Lot Number", "Planned production time (minutes)"];
    const data = report.rows.map(row => [row.plan.date.slice(0, 10), row.machine, row.shift, row.product, row.plan.schedule?.offProduction ? "OFF Production" : "Production", row.plan.schedule?.reason ?? "", row.plan.schedule?.batchNumber ?? "", row.plan.schedule?.lotNumber ?? "", row.plan.plannedMinutes]);
    const escape = (value: string | number) => `"${String(value).replace(/^[\s]*[=+@\-\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const csv = [headers, ...data].map(row => row.map(escape).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "production-plans.csv"; link.click(); URL.revokeObjectURL(url);
  }
  function changeDate(value: string) {
    if (value !== report.filters.from) report.update("from", value);
    if (value !== report.filters.to) report.update("to", value);
  }
  return <Page title={section === "production" ? "Production Schedule" : "Downtime Schedule"}>
    {action.notice}{report.error && <Notice error>{report.error}</Notice>}
    {!allowed && <Notice>Shift planning requires an administrator or supervisor.</Notice>}
    {section === "downtime" && <PlannedDowntimePage masters={report.masters} refresh={() => setPlannedVersion(v => v + 1)} />}
    <Modal isOpen={open && allowed} onClose={close} showCloseButton={false} className="mx-4 max-h-[90vh] max-w-6xl overflow-y-auto p-5 sm:p-7">
      <div role="dialog" aria-modal="true" aria-labelledby="planner-modal-title" className="space-y-5">
      <div className="flex items-center justify-between gap-4"><h2 id="planner-modal-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">Add shift plan</h2><button type="button" aria-label="Close" disabled={action.busy} onClick={close} className="rounded-lg px-3 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800">✕</button></div>
      {saveError && <Notice error>{saveError}</Notice>}
      <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
      <ComponentCard title="Production schedule" desc="Shifts crossing midnight continue into the following day."><div className="grid gap-4 sm:grid-cols-2"><DateField label="Shift date" value={date} onChange={setDate} /><SelectField label="Machine / line" value={machine} onChange={setMachine} options={options(report.masters.machines)} /><SelectField label="Shift preset" value={shift} onChange={setShift} options={options(report.masters.shifts)} /><SelectField label="Product" value={product} onChange={setProduct} options={options(report.masters.products)} /></div>
        <div className="flex gap-2"><Button size="sm" variant={!off ? "primary" : "outline"} onClick={() => setOff(false)}>Plan Production</Button><Button size="sm" variant={off ? "primary" : "outline"} onClick={() => setOff(true)}>OFF Production</Button></div>
        {off ? <SelectField label="Non-production category" value={reason} onChange={setReason} options={["Holiday", "Planned maintenance", "PPIC plan", "Force majeure", "Training / workshop"].map(x => ({ value: x, label: x }))} /> : <div className="grid gap-4 sm:grid-cols-2"><Field label="Lot Number (optional)" value={lot} onChange={setLot} /><Field label="Batch (optional)" value={batch} onChange={setBatch} /></div>}
        {!off && <Field label="Exclusion details / notes" value={reason} onChange={setReason} />}
        <p className="text-sm text-gray-500">Break and downtime plans are deducted automatically. Overlapping time is counted once.</p>
        {!off && preset && !preset.useBreakSchedules && (preset.breakMinutes ?? 0) > 0 && !preset.breakStartTime && <Notice error>Set the break start time or select break schedules in Configuration → Shift presets before creating this plan.</Notice>}
        {!off && plannedReady && plannedState.error && <Notice error>{plannedState.error}</Notice>}
        {!off && plannedRows.length > 0 && <div className="space-y-2 text-sm"><p className="font-medium">Planned downtime for this shift</p>{plannedRows.map(row => <p key={row.id}>{report.masters.downtimeTypes.find(x => x.id === row.downtimeTypeId)?.name ?? "Downtime"}: {row.startAt.replace("T", " ").slice(0, 16)} – {row.endAt.replace("T", " ").slice(0, 16)}</p>)}</div>}
        <div className="flex flex-wrap gap-3"><Button size="sm" variant="outline" disabled={action.busy} onClick={close}>Cancel</Button><Button size="sm" disabled={action.busy || !date || !machine || !shift || !product || (off && !reason) || (!off && (!plannedReady || !!plannedState.error || (!preset?.useBreakSchedules && (preset?.breakMinutes ?? 0) > 0 && !preset?.breakStartTime) || excluded >= gross))} onClick={() => void savePlan()}>{action.busy ? "Saving..." : "Save shift plan"}</Button></div>
      </ComponentCard>
      <ComponentCard title="Plan summary"><dl className="space-y-4 text-sm">{[["Shift hours", preset ? `${preset.startTime} – ${preset.endTime}` : "—"], ["Shift duration", `${number(gross)} minutes`], ["Break", `${number(breakMinutes)} minutes`], ["Planned downtime", plannedReady ? `${number(plannedMinutes)} minutes` : "—"], ["Overlap with break", plannedReady ? `${number(overlapMinutes)} minutes` : "—"], ["Excluded time", off ? `${number(gross)} minutes` : plannedReady ? `${number(excluded)} minutes` : "—"], ["Planned Production Time", off ? "0 minutes" : plannedReady ? `${number(net)} minutes` : "—"], ["Theoretical target", plannedReady && selectedProduct?.idealCycleSeconds ? `${number(net * 60 / selectedProduct.idealCycleSeconds)} ${selectedProduct.unit}` : "—"], ["Mode", off ? "OFF Production" : "Production"]].map(([key, value]) => <div key={key} className="flex justify-between gap-4 border-b border-gray-100 pb-3 dark:border-gray-800"><dt className="text-gray-500">{key}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl></ComponentCard>
      </div></div>
    </Modal>
    {section === "production" && <Records title="Production Schedule" rows={report.rows} loading={report.loading} initialLimit={50} showSearch={false}
      actions={<><Button size="sm" variant="outline" className="h-10" disabled={report.loading || !!report.error} onClick={exportPlans}>Export CSV</Button>{allowed && <><ProductionPlanImport masters={report.masters} onImported={report.refresh} disabled={report.loading || !!report.error} /><Button size="sm" className="h-10" onClick={() => { setSaveError(""); setOpen(true); }}>+ Add Plan</Button></>}</>}
      toolbarRight={<><label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">Machine / line<select aria-label="Machine / line" className="h-10 rounded-lg border border-gray-300 bg-transparent px-3 text-sm dark:border-gray-700 dark:bg-gray-900" value={report.filters.machineId} onChange={e => { if (e.target.value !== report.filters.machineId) report.update("machineId", e.target.value); }}><option value="">All</option>{report.masters.machines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><DateField label="Date" value={report.filters.from} onChange={changeDate} inline />{(report.filters.machineId || report.filters.from) && <button type="button" aria-label="Clear filters" className="rounded-lg px-3 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800" onClick={() => { if (report.filters.machineId) report.update("machineId", ""); changeDate(""); }}>✕</button>}</>}
      columns={[...baseColumns.filter(column => column.key !== "status"), { key: "lot", header: "Lot Number", accessor: r => r.plan.schedule?.lotNumber || "?" }, { key: "mode", header: "Mode", accessor: r => r.plan.schedule?.offProduction ? "OFF Production" : "Production" }, { key: "minutes", header: "PPT (minutes)", accessor: r => number(r.plan.plannedMinutes) }, { key: "action", header: "Actions", accessor: r => <PlanLink row={r} path="/operator" /> }]} />}
  </Page>;
}
