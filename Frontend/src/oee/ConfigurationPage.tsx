"use client";
import { ActionButton } from "./ActionIcon";
import { confirmAction } from "@/components/common/ConfirmationHost";
import Link from "next/link";

import { useEffect, useState } from "react";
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

export default function ConfigurationPage({ section = "masters", initialLocationId = "" }: { section?: string; initialLocationId?: string }) {
  const report = useReport(); const action = useAction(); const allowed = permissions().manage;
  const [unitOptions, setUnitOptions] = useState<{ code: string; name: string }[]>([]);
  const [unitError, setUnitError] = useState("");
  useEffect(() => { if (section !== "products") return; const abort = new AbortController(); request<{ code: string; name: string }[]>("/production-units", "GET", undefined, abort.signal).then(setUnitOptions).catch(error => { if (!abort.signal.aborted) setUnitError(error instanceof Error ? error.message : "Unable to load units."); }); return () => abort.abort(); }, [section]);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [editingMaster, setEditingMaster] = useState<Master | null>(null);
  const [addMachineOpen, setAddMachineOpen] = useState(false);
  const [shiftError, setShiftError] = useState("");
  const [editingMachine, setEditingMachine] = useState<Master | null>(null);
  const [entityId, setEntityId] = useState(""); const [machineEntityId, setMachineEntityId] = useState("");
  const [machineSpeed, setMachineSpeed] = useState(""); const [machineMin, setMachineMin] = useState(""); const [machineMax, setMachineMax] = useState("");
  const [machineError, setMachineError] = useState("");
  const [editingShift, setEditingShift] = useState<Master | null>(null); const [editBreakStart, setEditBreakStart] = useState(""); const [breakError, setBreakError] = useState("");
  const [assignShift, setAssignShift] = useState<Master | null>(null); const [selectedBreaks, setSelectedBreaks] = useState<number[]>([]); const [assignError, setAssignError] = useState("");
  const kind = section === "presets" ? "shifts" : section === "downtime" ? "downtime-types" : section === "products" ? "products" : "machines";
  const [location, setLocation] = useState("");
  const [locationFilter, setLocationFilter] = useState(initialLocationId);
  const [name, setName] = useState(""); const [cycle, setCycle] = useState(""); const [unit, setUnit] = useState("unit");
  const [capacity, setCapacity] = useState(""); const [speed, setSpeed] = useState(""); const [minSpeed, setMinSpeed] = useState(""); const [maxSpeed, setMaxSpeed] = useState(""); const [setup, setSetup] = useState("");
  function reciprocal(value: string) {
    const n = Number(value);
    if (!value.trim() || !Number.isFinite(n) || n <= 0) return "";
    const result = Math.round((3600 / n) * 10000) / 10000;
    return result > 0 && Number.isFinite(result) ? String(result) : "";
  }
  function changeCapacity(value: string) { setCapacity(value); setCycle(reciprocal(value)); }
  function changeCycle(value: string) { setCycle(value); setCapacity(reciprocal(value)); }
  const [start, setStart] = useState("06:00"); const [end, setEnd] = useState("14:00"); const [breaks, setBreaks] = useState("60"); const [breakStart, setBreakStart] = useState("12:00"); const [counts, setCounts] = useState(true);
  const titles: Record<string, string> = { masters: "Machine master", products: "Product master", presets: "Shift presets", downtime: "Downtime type" };
  const items = kind === "downtime-types" ? report.masters.downtimeTypes : kind === "shifts" ? report.masters.shifts : kind === "products" ? report.masters.products : report.masters.machines.filter(machine => !locationFilter || String(machine.locationId) === locationFilter);
  const conflictingShift = start && end ? report.masters.shifts.find(shift => shift.id !== editingMaster?.id && shift.startTime && shift.endTime && overlaps(start, end, shift.startTime, shift.endTime)) : undefined;
  async function save() {
    await request(`/${kind}${editingMaster ? `/${editingMaster.id}` : ""}`, editingMaster ? "PUT" : "POST", { name, entityId: kind === "machines" ? entityId.trim() || null : null, locationId: kind === "machines" && location ? Number(location) : null, idealCycleSeconds: Number(cycle), unit, capacityPerHour: capacity.trim() ? Number(capacity) : null, standardSpeedPpm: speed.trim() ? Number(speed) : null, minSpeedPpm: minSpeed.trim() ? Number(minSpeed) : null, maxSpeedPpm: maxSpeed.trim() ? Number(maxSpeed) : null, setupMinutes: setup.trim() ? Number(setup) : null, startTime: start, endTime: end, breakMinutes: Number(breaks), breakStartTime: Number(breaks) > 0 ? breakStart : null, countsForOee: counts });
    setEditingMaster(null); setName(""); setSpeed(""); setMinSpeed(""); setMaxSpeed(""); if (kind === "products") { setCycle(""); setCapacity(""); setSetup(""); } report.refresh();
  }
  async function changeMachineLocation(machine: Master, value: string) {
    const nextId = value ? Number(value) : null;
    if (nextId === (machine.locationId ?? null)) return;
    const from = machine.locationName || "Not assigned";
    const to = report.masters.locations.find(item => item.id === nextId)?.name || "Not assigned";
    if (!await confirmAction(`Move ${machine.name} from ${from} to ${to}? This also changes the location shown for its historical records.`)) return;
    await action.run(async () => { await request(`/machines/${machine.id}/location`, "PUT", { locationId: nextId }); report.refresh(); }, "Machine location updated.");
  }
  async function deleteMachine(machine: Master) {
    if (!await confirmAction(`Delete machine ${machine.name}${machine.locationName ? ` (${machine.locationName})` : ""}?`)) return;
    await action.run(async () => { await request(`/machines/${machine.id}`, "DELETE"); report.refresh(); }, "Machine deleted.");
  }
  async function removeMaster(item: Master) {
    if (!await confirmAction(`Delete ${item.name}?`)) return;
    await action.run(async () => { await request(`/${kind}/${item.id}`, "DELETE"); report.refresh(); }, "Deleted.");
  }
  function openShiftModal() {
    setEditingMaster(null); setName(""); setStart("06:00"); setEnd("14:00"); setBreaks("60"); setBreakStart("12:00"); setShiftError(""); setShiftModalOpen(true);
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
        await request(`/machines/${editingMachine.id}/details`, "PUT", { entityId: machineEntityId.trim() || null, standardSpeedPpm: machineSpeed.trim() ? Number(machineSpeed) : null, minSpeedPpm: machineMin.trim() ? Number(machineMin) : null, maxSpeedPpm: machineMax.trim() ? Number(machineMax) : null });
        setEditingMachine(null); report.refresh();
      } catch (error) { setMachineError(error instanceof Error ? error.message : "An error occurred."); throw error; }
    });
  }
  return <Page title={titles[section]}>
    {report.error && <Notice error>{report.error}</Notice>}{unitError && <Notice error>{unitError}</Notice>}{action.notice}
    {kind !== "machines" && kind !== "shifts" && <ComponentCard title={titles[section]}>
      {allowed ? <div className="grid items-end gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1.4fr)_minmax(0,1fr)_auto]"><Field label="Name" value={name} onChange={setName} />
        {kind === "products" && <><Field label="Capacity (U/HR)" type="number" value={capacity} onChange={changeCapacity} step={0.0001} /><Field label="Setup (minutes)" type="number" value={setup} onChange={setSetup} /><Field label="Ideal cycle time (seconds per unit)" type="number" value={cycle} onChange={changeCycle} step={0.0001} /><SelectField label="Production unit" value={unit} onChange={setUnit} options={unitOptions.map(item => ({ value: item.code, label: item.name }))} /><div className="flex min-h-11 items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-300 col-span-full order-last"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5 shrink-0 text-brand-500"><circle cx="12" cy="12" r="9" /><path strokeLinecap="round" d="M12 11v5m0-8h.01" /></svg><p>Capacity and cycle time update automatically. <span className="text-gray-500 dark:text-gray-400">Calculated values are rounded to 4 decimal places.</span></p></div></>}
        {kind === "downtime-types" && <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={counts} onChange={e => setCounts(e.target.checked)} />Reduces OEE run time after verification</label>}
      <div className="flex flex-wrap gap-2"><Button size="sm" className="h-11" disabled={action.busy || !name.trim() || (kind === "products" && (!unitOptions.some(item => item.code === unit) || !capacity.trim() || Number(capacity) <= 0 || Number(cycle) <= 0 || Number(cycle) > 86400 || [capacity, setup].some(invalidValue)))} onClick={() => void action.run(save)}>{editingMaster ? "Save changes" : `Add ${kind === "products" ? "product" : "downtime type"}`}</Button>{editingMaster && <Button size="sm" variant="outline" onClick={() => { setEditingMaster(null); setName(""); setCycle(""); setCapacity(""); setSetup(""); }}>Cancel</Button>}</div></div> : <Notice>You can view configuration. Changes require an administrator or supervisor.</Notice>}
    </ComponentCard>}
    <Modal isOpen={addMachineOpen} onClose={() => { if (!action.busy) setAddMachineOpen(false); }} className="mx-4 max-w-xl p-6 sm:p-8"><div role="dialog" aria-modal="true" aria-labelledby="add-machine-title" className="space-y-5"><h2 id="add-machine-title" className="text-lg font-semibold">Add machine</h2><div className="grid gap-4 sm:grid-cols-2"><Field label="Machine name" value={name} onChange={setName} disabled={action.busy} /><SelectField label="Location" value={location} onChange={setLocation} disabled={action.busy} options={report.masters.locations.map(item => ({ value: String(item.id), label: item.name }))} /></div><Field label="Entity ID (optional)" value={entityId} onChange={setEntityId} disabled={action.busy} /><Field label="Standard speed (PPM)" type="number" value={speed} onChange={setSpeed} disabled={action.busy} /><div className="grid gap-4 sm:grid-cols-2"><Field label="Min speed (PPM)" type="number" value={minSpeed} onChange={setMinSpeed} disabled={action.busy} /><Field label="Max speed (PPM)" type="number" value={maxSpeed} onChange={setMaxSpeed} disabled={action.busy} /></div><p className="text-sm text-gray-500">Speed fields are optional. Minimum must not exceed maximum.</p><div className="flex justify-end gap-3"><Button size="sm" disabled={action.busy || !name.trim() || !location || entityId.length > 150 || [speed, minSpeed, maxSpeed].some(invalidValue) || (!!minSpeed && !!maxSpeed && Number(minSpeed) > Number(maxSpeed))} onClick={() => void action.run(async () => { await save(); setAddMachineOpen(false); }, "Machine added.")}>Add machine</Button></div></div></Modal>
    <Modal isOpen={shiftModalOpen} onClose={closeShiftModal} className="mx-4 max-w-xl p-6 sm:p-8">
      <div role="dialog" aria-modal="true" aria-labelledby="add-shift-title" className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h2 id="add-shift-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">{editingMaster ? "Edit shift preset" : "Add shift preset"}</h2>
          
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
          
          <Button size="sm" disabled={action.busy || !!conflictingShift || report.loading || !name.trim() || !start || !end || !breaks.trim() || !Number.isFinite(Number(breaks)) || Number(breaks) < 0 || (Number(breaks) > 0 && !breakStart)} onClick={() => void saveShift()}>{action.busy ? "Saving..." : "Save shift preset"}</Button>
        </div>
      </div>
    </Modal>
    <Modal isOpen={!!editingShift} onClose={() => { if (!action.busy) setEditingShift(null); }} className="mx-4 max-w-md p-6 sm:p-8">
      <div role="dialog" aria-modal="true" aria-labelledby="edit-break-title" className="space-y-6"><h2 id="edit-break-title" className="text-lg font-semibold">Break start | {editingShift?.name}</h2><p className="text-sm text-gray-500">Break duration: {editingShift?.breakMinutes ?? 0} minutes.</p>{breakError && <Notice error>{breakError}</Notice>}<Field label="Break start time" type="time" step={60} value={editBreakStart} onChange={setEditBreakStart} disabled={action.busy} /><div className="flex justify-end gap-3"><Button size="sm" disabled={action.busy || !editBreakStart} onClick={() => void action.run(async () => { try { await request(`/shifts/${editingShift!.id}/break-start`, "PUT", { breakStartTime: editBreakStart }); setEditingShift(null); report.refresh(); } catch (error) { setBreakError(error instanceof Error ? error.message : "Unable to save break time."); throw error; } })}>Save</Button></div></div>
    </Modal>
    <Modal isOpen={!!assignShift} onClose={() => { if (!action.busy) setAssignShift(null); }} className="mx-4 max-h-[90vh] max-w-xl overflow-y-auto p-6 sm:p-8">
      <div role="dialog" aria-modal="true" aria-labelledby="shift-breaks-title" className="space-y-5"><h2 id="shift-breaks-title" className="text-lg font-semibold">Break schedules | {assignShift?.name}</h2><p className="text-sm text-gray-500">Select configured interruptions such as break or cleaning for this shift. Only selected schedules apply to new plans and replace the previous single break.</p>{assignError && <Notice error>{assignError}</Notice>}{report.masters.breakSchedules.length ? <div className="space-y-2">{report.masters.breakSchedules.map(item => <label key={item.id} className="flex items-center gap-3 rounded-lg border border-gray-200 p-3 text-sm dark:border-gray-700"><input type="checkbox" checked={selectedBreaks.includes(item.id)} disabled={action.busy} onChange={e => setSelectedBreaks(list => e.target.checked ? [...list, item.id] : list.filter(id => id !== item.id))} /><span>{item.name} ({item.startTime} - {item.endTime})</span></label>)}</div> : <Notice>Add break schedules in Configuration  /  Break schedules first.</Notice>}<div className="flex justify-end gap-3"><Button size="sm" disabled={action.busy} onClick={() => void action.run(async () => { try { await request(`/shifts/${assignShift!.id}/break-schedules`, "PUT", { breakScheduleIds: selectedBreaks }); setAssignShift(null); report.refresh(); } catch (error) { setAssignError(error instanceof Error ? error.message : "Unable to save breaks."); throw error; } })}>Save interruptions</Button></div></div>
    </Modal>
    <Modal isOpen={!!editingMachine} onClose={() => { if (!action.busy) setEditingMachine(null); }} className="mx-4 max-w-md p-6 sm:p-8">
      <div role="dialog" aria-modal="true" aria-labelledby="edit-machine-speed-title" className="space-y-6">
        <h2 id="edit-machine-speed-title" className="text-lg font-semibold">Standard speed | {editingMachine?.name}</h2>
        {machineError && <Notice error>{machineError}</Notice>}
        <Field label="Entity ID (optional)" value={machineEntityId} onChange={setMachineEntityId} disabled={action.busy} /><Field label="Standard speed (PPM)" type="number" value={machineSpeed} onChange={setMachineSpeed} disabled={action.busy} /><div className="grid gap-4 sm:grid-cols-2"><Field label="Min speed (PPM)" type="number" value={machineMin} onChange={setMachineMin} disabled={action.busy} /><Field label="Max speed (PPM)" type="number" value={machineMax} onChange={setMachineMax} disabled={action.busy} /></div><p className="text-sm text-gray-500">All speed fields are optional. Minimum must not exceed maximum.</p>
        <div className="flex justify-end gap-3"><Button size="sm" disabled={action.busy || machineEntityId.length > 150 || [machineSpeed, machineMin, machineMax].some(invalidValue) || (!!machineMin && !!machineMax && Number(machineMin) > Number(machineMax))} onClick={() => void saveMachineSpeed()}>Save</Button></div>
      </div>
    </Modal>
    <Records title={kind === "machines" ? "Machines" : kind === "shifts" ? "Shift presets" : "Configuration list"} toolbarRight={kind === "machines" ? <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">Location<select aria-label="Filter machines by location" value={locationFilter} onChange={event => setLocationFilter(event.target.value)} className="h-10 rounded-lg border border-gray-300 bg-transparent px-3 text-sm dark:border-gray-700 dark:bg-gray-900"><option value="">All locations</option>{report.masters.locations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : undefined} rows={items} loading={report.loading} actions={allowed && kind === "machines" ? <Button size="sm" className="h-10" disabled={action.busy} onClick={() => { setName(""); setEntityId(""); setLocation(""); setSpeed(""); setMinSpeed(""); setMaxSpeed(""); setAddMachineOpen(true); }}>+ Add machine</Button> : allowed && kind === "shifts" ? <Button size="sm" className="h-10" disabled={action.busy} onClick={openShiftModal}>+ Add Shift</Button> : undefined} columns={[{ key: "name", header: kind === "products" ? "Product name" : "Name" }, ...(kind === "machines" ? [{ key: "entityId", align: "center" as const, header: "Entity ID", accessor: (r: Master) => r.entityId || "-" }, { key: "location", align: "center" as const, header: "Location", accessor: (r: Master) => allowed ? <select aria-label={`Location for ${r.name}`} value={r.locationId ?? ""} disabled={action.busy} onChange={e => void changeMachineLocation(r, e.target.value)} className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900"><option value="">Not assigned</option>{report.masters.locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}</select> : r.locationName || "Not assigned" }, { key: "standardSpeedPpm", align: "center" as const, header: "Standard speed (PPM)", accessor: (r: Master) => number(r.standardSpeedPpm) }, { key: "minSpeedPpm", align: "center" as const, header: "Min speed (PPM)", accessor: (r: Master) => number(r.minSpeedPpm) }, { key: "maxSpeedPpm", align: "center" as const, header: "Max speed (PPM)", accessor: (r: Master) => number(r.maxSpeedPpm) }, ...([{ key: "editSpeed", header: "Actions", accessor: (r: Master) => <div className="flex items-center justify-center gap-1"><Link href={`/configuration/machines/${r.id}/parts`} title="Assets / parts" aria-label={`Assets and parts for ${r.name}`} className="inline-flex size-11 items-center justify-center rounded-lg text-brand-600 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:text-brand-300 dark:hover:bg-gray-800"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.1 5.1L4.4 16.6a2.1 2.1 0 0 0 3 3l5.2-5.2a4 4 0 0 0 5.1-5.1l-2.4 2.4-2.8-.5-.5-2.8 2.7-2.1Z" /></svg></Link>{allowed && <><ActionButton kind="edit" label="Edit machine" onClick={() => { setEditingMachine(r); setMachineEntityId(r.entityId ?? ""); setMachineSpeed(r.standardSpeedPpm == null ? "" : String(r.standardSpeedPpm)); setMachineMin(r.minSpeedPpm == null ? "" : String(r.minSpeedPpm)); setMachineMax(r.maxSpeedPpm == null ? "" : String(r.maxSpeedPpm)); setMachineError(""); }} /><ActionButton kind="delete" label="Delete machine" disabled={action.busy} onClick={() => void deleteMachine(r)} /></>}</div> }])] : kind === "products" ? [{ key: "capacityPerHour", align: "center" as const, header: "Capacity (U/HR)", accessor: (r: typeof items[number]) => number(r.capacityPerHour) }, { key: "setupMinutes", align: "center" as const, header: "Setup (min)", accessor: (r: typeof items[number]) => number(r.setupMinutes) }, { key: "unit", align: "center" as const, header: "Unit" }, { key: "idealCycleSeconds", align: "center" as const, header: "Ideal cycle time (seconds)" }, ...(allowed ? [{ key: "actions", header: "Actions", accessor: (r: Master) => <div className="flex justify-center"><ActionButton kind="edit" label="Edit product" onClick={() => { setEditingMaster(r); setName(r.name); setCycle(String(r.idealCycleSeconds ?? "")); setCapacity(String(r.capacityPerHour ?? "")); setSetup(String(r.setupMinutes ?? "")); setUnit(r.unit ?? "unit"); }} /><ActionButton kind="delete" label="Delete product" onClick={() => void removeMaster(r)} /></div> }] : [])] : kind === "shifts" ? [{ key: "startTime", header: "Start" }, { key: "endTime", header: "End" }, { key: "breakMinutes", header: "Break (minutes)" }, { key: "breakStartTime", header: "Break start" }, { key: "breakSchedules", header: "Default interruptions", accessor: (r: Master) => r.useBreakSchedules ? report.masters.shiftBreaks.filter(link => link.shiftId === r.id).map(link => report.masters.breakSchedules.find(b => b.id === link.breakScheduleId)?.name).filter(Boolean).join(", ") || "None" : "Single break" }, ...(allowed ? [{ key: "editBreak", header: "Actions", accessor: (r: Master) => <div className="flex flex-wrap justify-center gap-2"><ActionButton kind="edit" label="Edit shift" onClick={() => { setEditingMaster(r); setName(r.name); setStart(r.startTime ?? ""); setEnd(r.endTime ?? ""); setBreaks(String(r.breakMinutes ?? 0)); setBreakStart(r.breakStartTime ?? ""); setShiftError(""); setShiftModalOpen(true); }} /><ActionButton kind="delete" label="Delete shift" onClick={() => void removeMaster(r)} /><button type="button" disabled={action.busy} className="min-h-11 rounded-lg px-3 text-sm font-medium text-brand-600 hover:bg-brand-50 disabled:opacity-40 dark:text-brand-300 dark:hover:bg-gray-800" onClick={() => { setAssignShift(r); setSelectedBreaks(report.masters.shiftBreaks.filter(link => link.shiftId === r.id).map(link => link.breakScheduleId)); setAssignError(""); }}>Set breaks</button>{!r.useBreakSchedules && (r.breakMinutes ?? 0) > 0 && <ActionButton kind="time" label="Set break time" onClick={() => { setEditingShift(r); setEditBreakStart(r.breakStartTime ?? ""); setBreakError(""); }} />}</div> }] : [])] : kind === "downtime-types" ? [{ key: "countsForOee", header: "Reduces run time", accessor: (r: typeof items[number]) => r.countsForOee ? "Yes, after verification" : "No" }] : [])]} />
  </Page>;
}
