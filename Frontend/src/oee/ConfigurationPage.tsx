"use client";
import { ActionButton } from "./ActionIcon";

import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { ComponentCard, Button, Page, Field, SelectField, Notice, Records, request, useAction, useReport, permissions, number, type Master } from "./shared";

function timeSeconds(value: string) {
  const parts = value.split(":").map(Number);
  return parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
}

function overlaps(start: string, end: string, otherStart: string, otherEnd: string) {
  const day = 86400;
  const a = timeSeconds(start), c = timeSeconds(otherStart);
  let b = timeSeconds(end), d = timeSeconds(otherEnd);
  if (b <= a) b += day;
  if (d <= c) d += day;
  return [c - day, c, c + day].some(other => a < other + (d - c) && other < b);
}

export default function ConfigurationPage({ section = "masters" }: { section?: string }) {
  const report = useReport(); const action = useAction(); const allowed = permissions().manage;
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [shiftError, setShiftError] = useState("");
  const [editingMachine, setEditingMachine] = useState<Master | null>(null);
  const [machineSpeed, setMachineSpeed] = useState("");
  const [machineError, setMachineError] = useState("");
  const [editingShift, setEditingShift] = useState<Master | null>(null); const [editBreakStart, setEditBreakStart] = useState(""); const [breakError, setBreakError] = useState("");
  const [assignShift, setAssignShift] = useState<Master | null>(null); const [selectedBreaks, setSelectedBreaks] = useState<number[]>([]); const [assignError, setAssignError] = useState("");
  const kind = section === "presets" ? "shifts" : section === "downtime" ? "downtime-types" : section === "products" ? "products" : "machines";
  const [name, setName] = useState(""); const [cycle, setCycle] = useState(""); const [unit, setUnit] = useState("unit");
  const [capacity, setCapacity] = useState(""); const [speed, setSpeed] = useState(""); const [setup, setSetup] = useState("");
  const [start, setStart] = useState("06:00"); const [end, setEnd] = useState("14:00"); const [breaks, setBreaks] = useState("60"); const [breakStart, setBreakStart] = useState("12:00"); const [counts, setCounts] = useState(true);
  const titles: Record<string, string> = { masters: "Machine master", products: "Product master", presets: "Shift presets", downtime: "Downtime type" };
  const items = kind === "downtime-types" ? report.masters.downtimeTypes : kind === "shifts" ? report.masters.shifts : kind === "products" ? report.masters.products : report.masters.machines;
  const conflictingShift = start && end ? report.masters.shifts.find(shift => shift.startTime && shift.endTime && overlaps(start, end, shift.startTime, shift.endTime)) : undefined;
  async function save() {
    await request(`/${kind}`, "POST", { name, idealCycleSeconds: Number(cycle), unit, capacityPerHour: capacity.trim() ? Number(capacity) : null, standardSpeedPpm: speed.trim() ? Number(speed) : null, setupMinutes: setup.trim() ? Number(setup) : null, startTime: start, endTime: end, breakMinutes: Number(breaks), breakStartTime: Number(breaks) > 0 ? breakStart : null, countsForOee: counts });
    setName(""); setSpeed(""); if (kind === "products") { setCycle(""); setCapacity(""); setSetup(""); } report.refresh();
  }
  function openShiftModal() {
    setName(""); setStart("06:00"); setEnd("14:00"); setBreaks("60"); setBreakStart("12:00"); setShiftError(""); setShiftModalOpen(true);
  }
  function closeShiftModal() {
    if (!action.busy) setShiftModalOpen(false);
  }
  async function saveShift() {
    setShiftError("");
    await action.run(async () => {
      try { await save(); setShiftModalOpen(false); }
      catch (error) { setShiftError(error instanceof Error ? error.message : "An error occurred."); throw error; }
    });
  }
  const invalidValue = (value: string) => value.trim() !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 9999999999);
  async function saveMachineSpeed() {
    if (!editingMachine) return;
    setMachineError("");
    await action.run(async () => {
      try {
        await request(`/machines/${editingMachine.id}/standard-speed`, "PUT", { standardSpeedPpm: machineSpeed.trim() ? Number(machineSpeed) : null });
        setEditingMachine(null); report.refresh();
      } catch (error) { setMachineError(error instanceof Error ? error.message : "An error occurred."); throw error; }
    });
  }
  return <Page title={titles[section]}>
    {report.error && <Notice error>{report.error}</Notice>}{action.notice}
    <ComponentCard title={titles[section]}>
      {allowed ? kind === "shifts" ? <Button size="sm" onClick={openShiftModal}>Add shift preset</Button> : <div className="grid items-end gap-4 md:grid-cols-2 xl:grid-cols-4"><Field label="Name" value={name} onChange={setName} />
        {kind === "machines" && <Field label="Standard speed (PPM)" type="number" value={speed} onChange={setSpeed} />}
        {kind === "products" && <><Field label="Capacity (U/HR)" type="number" value={capacity} onChange={setCapacity} /><Field label="Setup (minutes)" type="number" value={setup} onChange={setSetup} /><Field label="Ideal cycle time (seconds per unit)" type="number" value={cycle} onChange={setCycle} /><SelectField label="Production unit" value={unit} onChange={setUnit} options={[{ value: "unit", label: "Unit" }, { value: "kg", label: "Kilogram (kg)" }]} /><div className="rounded-lg bg-gray-50 p-4 text-sm dark:bg-gray-800">Ideal capacity from cycle time<br /><strong>{Number(cycle) > 0 ? number(3600 / Number(cycle)) : "—"} {unit}/hour</strong></div></>}
        {kind === "downtime-types" && <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={counts} onChange={e => setCounts(e.target.checked)} />Reduces OEE run time after verification</label>}
      <div><Button size="sm" className="h-11" disabled={action.busy || !name.trim() || (kind === "machines" && invalidValue(speed)) || (kind === "products" && (Number(cycle) <= 0 || [capacity, setup].some(invalidValue)))} onClick={() => void action.run(save)}>Add {kind === "products" ? "product" : kind === "machines" ? "machine" : "downtime type"}</Button></div></div> : <Notice>You can view configuration. Changes require an administrator or supervisor.</Notice>}
    </ComponentCard>
    <Modal isOpen={shiftModalOpen} onClose={closeShiftModal} showCloseButton={false} className="mx-4 max-w-xl p-6 sm:p-8">
      <div role="dialog" aria-modal="true" aria-labelledby="add-shift-title" className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h2 id="add-shift-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">Add shift preset</h2>
          <button type="button" aria-label="Close" disabled={action.busy} onClick={closeShiftModal} className="rounded-lg px-3 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800">✕</button>
        </div>
        {shiftError && <Notice error>{shiftError}</Notice>}
        {conflictingShift && <Notice error>Shift time overlaps with {conflictingShift.name} ({conflictingShift.startTime} - {conflictingShift.endTime}). Choose a different time.</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" value={name} onChange={setName} disabled={action.busy} />
          <Field label="Standard break (minutes)" type="number" value={breaks} onChange={setBreaks} disabled={action.busy} />
          <Field label="Start time" type="time" step={60} value={start} onChange={setStart} disabled={action.busy} />
          <Field label="End time" type="time" step={60} value={end} onChange={setEnd} disabled={action.busy} />
          {Number(breaks) > 0 && <Field label="Break start time" type="time" step={60} value={breakStart} onChange={setBreakStart} disabled={action.busy} />}
        </div>
        <div className="flex justify-end gap-3">
          <Button size="sm" variant="outline" disabled={action.busy} onClick={closeShiftModal}>Cancel</Button>
          <Button size="sm" disabled={action.busy || !!conflictingShift || report.loading || !name.trim() || !start || !end || !breaks.trim() || !Number.isFinite(Number(breaks)) || Number(breaks) < 0 || (Number(breaks) > 0 && !breakStart)} onClick={() => void saveShift()}>{action.busy ? "Saving..." : "Save shift preset"}</Button>
        </div>
      </div>
    </Modal>
    <Modal isOpen={!!editingShift} onClose={() => { if (!action.busy) setEditingShift(null); }} showCloseButton={false} className="mx-4 max-w-md p-6 sm:p-8">
      <div role="dialog" aria-modal="true" aria-labelledby="edit-break-title" className="space-y-6"><h2 id="edit-break-title" className="text-lg font-semibold">Break start · {editingShift?.name}</h2><p className="text-sm text-gray-500">Break duration: {editingShift?.breakMinutes ?? 0} minutes.</p>{breakError && <Notice error>{breakError}</Notice>}<Field label="Break start time" type="time" step={60} value={editBreakStart} onChange={setEditBreakStart} disabled={action.busy} /><div className="flex justify-end gap-3"><Button size="sm" variant="outline" disabled={action.busy} onClick={() => setEditingShift(null)}>Cancel</Button><Button size="sm" disabled={action.busy || !editBreakStart} onClick={() => void action.run(async () => { try { await request(`/shifts/${editingShift!.id}/break-start`, "PUT", { breakStartTime: editBreakStart }); setEditingShift(null); report.refresh(); } catch (error) { setBreakError(error instanceof Error ? error.message : "Unable to save break time."); throw error; } })}>Save</Button></div></div>
    </Modal>
    <Modal isOpen={!!assignShift} onClose={() => { if (!action.busy) setAssignShift(null); }} showCloseButton={false} className="mx-4 max-h-[90vh] max-w-xl overflow-y-auto p-6 sm:p-8">
      <div role="dialog" aria-modal="true" aria-labelledby="shift-breaks-title" className="space-y-5"><h2 id="shift-breaks-title" className="text-lg font-semibold">Break schedules · {assignShift?.name}</h2><p className="text-sm text-gray-500">Select breaks inside this shift. Selected breaks replace the shift&apos;s previous single break for new plans.</p>{assignError && <Notice error>{assignError}</Notice>}{report.masters.breakSchedules.length ? <div className="space-y-2">{report.masters.breakSchedules.map(item => <label key={item.id} className="flex items-center gap-3 rounded-lg border border-gray-200 p-3 text-sm dark:border-gray-700"><input type="checkbox" checked={selectedBreaks.includes(item.id)} disabled={action.busy} onChange={e => setSelectedBreaks(list => e.target.checked ? [...list, item.id] : list.filter(id => id !== item.id))} /><span>{item.name} ({item.startTime} – {item.endTime})</span></label>)}</div> : <Notice>Add break schedules in Configuration → Break schedules first.</Notice>}<div className="flex justify-end gap-3"><Button size="sm" variant="outline" disabled={action.busy} onClick={() => setAssignShift(null)}>Cancel</Button><Button size="sm" disabled={action.busy} onClick={() => void action.run(async () => { try { await request(`/shifts/${assignShift!.id}/break-schedules`, "PUT", { breakScheduleIds: selectedBreaks }); setAssignShift(null); report.refresh(); } catch (error) { setAssignError(error instanceof Error ? error.message : "Unable to save breaks."); throw error; } })}>Save breaks</Button></div></div>
    </Modal>
    <Modal isOpen={!!editingMachine} onClose={() => { if (!action.busy) setEditingMachine(null); }} showCloseButton={false} className="mx-4 max-w-md p-6 sm:p-8">
      <div role="dialog" aria-modal="true" aria-labelledby="edit-machine-speed-title" className="space-y-6">
        <h2 id="edit-machine-speed-title" className="text-lg font-semibold">Standard speed · {editingMachine?.name}</h2>
        {machineError && <Notice error>{machineError}</Notice>}
        <Field label="Standard speed (PPM)" type="number" value={machineSpeed} onChange={setMachineSpeed} disabled={action.busy} />
        <div className="flex justify-end gap-3"><Button size="sm" variant="outline" disabled={action.busy} onClick={() => setEditingMachine(null)}>Cancel</Button><Button size="sm" disabled={action.busy || invalidValue(machineSpeed)} onClick={() => void saveMachineSpeed()}>Save</Button></div>
      </div>
    </Modal>
    <Records title="Configuration list" rows={items} loading={report.loading} columns={[{ key: "name", header: kind === "products" ? "Product name" : "Name" }, ...(kind === "machines" ? [{ key: "standardSpeedPpm", header: "Standard speed (PPM)", accessor: (r: Master) => number(r.standardSpeedPpm) }, ...(allowed ? [{ key: "editSpeed", header: "Actions", accessor: (r: Master) => <ActionButton kind="edit" label="Edit speed" onClick={() => { setEditingMachine(r); setMachineSpeed(r.standardSpeedPpm == null ? "" : String(r.standardSpeedPpm)); setMachineError(""); }} /> }] : [])] : kind === "products" ? [{ key: "capacityPerHour", header: "Capacity (U/HR)", accessor: (r: typeof items[number]) => number(r.capacityPerHour) }, { key: "setupMinutes", header: "Setup (min)", accessor: (r: typeof items[number]) => number(r.setupMinutes) }, { key: "unit", header: "Unit" }, { key: "idealCycleSeconds", header: "Ideal cycle time (seconds)" }] : kind === "shifts" ? [{ key: "startTime", header: "Start" }, { key: "endTime", header: "End" }, { key: "breakMinutes", header: "Break (minutes)" }, { key: "breakStartTime", header: "Break start" }, { key: "breakSchedules", header: "Break schedules", accessor: (r: Master) => r.useBreakSchedules ? report.masters.shiftBreaks.filter(link => link.shiftId === r.id).map(link => report.masters.breakSchedules.find(b => b.id === link.breakScheduleId)?.name).filter(Boolean).join(", ") || "None" : "Single break" }, ...(allowed ? [{ key: "editBreak", header: "Actions", accessor: (r: Master) => <div className="flex flex-wrap gap-2"><ActionButton kind="edit" label="Select breaks" onClick={() => { setAssignShift(r); setSelectedBreaks(report.masters.shiftBreaks.filter(link => link.shiftId === r.id).map(link => link.breakScheduleId)); setAssignError(""); }} />{!r.useBreakSchedules && (r.breakMinutes ?? 0) > 0 && <ActionButton kind="time" label="Set break time" onClick={() => { setEditingShift(r); setEditBreakStart(r.breakStartTime ?? ""); setBreakError(""); }} />}</div> }] : [])] : kind === "downtime-types" ? [{ key: "countsForOee", header: "Reduces run time", accessor: (r: typeof items[number]) => r.countsForOee ? "Yes, after verification" : "No" }] : [])]} />
  </Page>;
}
