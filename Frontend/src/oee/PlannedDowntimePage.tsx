"use client";
import ClearIcon from "@/components/common/ClearIcon";
import { confirmAction } from "@/components/common/ConfirmationHost";
import { ActionButton } from "./ActionIcon";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button, DateField, Field, Notice, Records, SelectField, localDate, number, options, permissions, request, useAction, type Masters , machineLocation } from "./shared";

export type PlannedDowntime = { id: number; date: string; machineId: number; shiftId: number; downtimeTypeId: number; startAt: string; endAt: string; reason: string; createdBy?: string };

export default function PlannedDowntimePage({ masters, refresh }: { masters: Masters; refresh: () => void }) {
  const action = useAction(); const allowed = permissions().manage;
  const [rows, setRows] = useState<PlannedDowntime[]>([]); const [version, setVersion] = useState(0); const [loading, setLoading] = useState(true); const [loadError, setLoadError] = useState("");
  const [filterLocation, setFilterLocation] = useState(""); const [formLocation, setFormLocation] = useState("");
  const [filterDate, setFilterDate] = useState(""); const [filterMachine, setFilterMachine] = useState("");
  const [open, setOpen] = useState(false); const [error, setError] = useState(""); const [date, setDate] = useState(localDate); const [machine, setMachine] = useState(""); const [shift, setShift] = useState(""); const [type, setType] = useState(""); const [start, setStart] = useState(""); const [end, setEnd] = useState(""); const [reason, setReason] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(); if (filterDate) params.set("date", filterDate); if (filterMachine) params.set("machineId", filterMachine);
    request<PlannedDowntime[]>(`/planned-downtimes?${params}`, "GET", undefined, controller.signal).then(data => { setRows(data); setLoadError(""); }).catch(e => { if (!controller.signal.aborted) setLoadError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filterDate, filterMachine, version]);
  const matchesLocation = (machineId: number, location: string) => { const machine = masters.machines.find(item => item.id === machineId); return !location || (location === "0" ? !machine?.locationId : String(machine?.locationId) === location); };
  const names = (list: Masters["machines"], id: number) => list.find(x => x.id === id)?.name ?? "—";
  function close() { if (!action.busy) setOpen(false); }
  async function save() {
    setError(""); await action.run(async () => { try {
      await request("/planned-downtimes", "POST", { date, machineId: Number(machine), shiftId: Number(shift), downtimeTypeId: Number(type), startAt: start, endAt: end, reason });
      setOpen(false); setStart(""); setEnd(""); setReason(""); setLoading(true); setVersion(v => v + 1); refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save downtime plan."); throw e; } });
  }
  async function remove(row: PlannedDowntime) {
    if (!await confirmAction("Delete this downtime plan?")) return;
    await action.run(async () => { await request(`/planned-downtimes/${row.id}`, "DELETE"); setLoading(true); setVersion(v => v + 1); refresh(); }, "Downtime plan deleted.");
  }
  return <>{action.notice}{loadError && <Notice error>{loadError}</Notice>}
    <Records title="Downtime Schedule" rows={rows.filter(row => matchesLocation(row.machineId, filterLocation))} loading={loading} initialLimit={50} showSearch={false}
      actions={allowed && <Button size="sm" className="h-10" onClick={() => { setError(""); setOpen(true); }}>+ Add Downtime Schedule</Button>}
      toolbarRight={<><label className="flex items-center gap-2 text-sm">Location<select aria-label="Filter location" className="h-10 rounded-lg border border-gray-300 bg-transparent px-3 dark:border-gray-700 dark:bg-gray-900" value={filterLocation} onChange={e => { setFilterLocation(e.target.value); setFilterMachine(""); }}><option value="">All</option><option value="0">Not assigned</option>{masters.locations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="flex items-center gap-2 text-sm">Machine / line<select aria-label="Filter downtime machine" className="h-10 rounded-lg border border-gray-300 bg-transparent px-3 dark:border-gray-700 dark:bg-gray-900" value={filterMachine} onChange={e => { setLoading(true); setFilterMachine(e.target.value); }}><option value="">All</option>{masters.machines.filter(m => matchesLocation(m.id, filterLocation)).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label><DateField label="Date" value={filterDate} onChange={value => { if (value !== filterDate) { setLoading(true); setFilterDate(value); } }} inline />{filterDate && <button type="button" aria-label="Clear date" className="min-h-11 rounded-lg px-3 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800" onClick={() => { setLoading(true); setFilterDate(""); }}><ClearIcon /></button>}</>}
      columns={[{ key: "date", header: "Date", accessor: r => r.date.slice(0, 10) }, { key: "location", header: "Location", accessor: r => machineLocation(masters, r.machineId) }, { key: "machineId", header: "Machine / line", accessor: r => names(masters.machines, r.machineId) }, { key: "shiftId", header: "Shift", accessor: r => names(masters.shifts, r.shiftId) }, { key: "downtimeTypeId", header: "Type", accessor: r => names(masters.downtimeTypes, r.downtimeTypeId) }, { key: "startAt", header: "Start", accessor: r => r.startAt.replace("T", " ").slice(0, 16) }, { key: "endAt", header: "End", accessor: r => r.endAt.replace("T", " ").slice(0, 16) }, { key: "duration", header: "Minutes", accessor: r => number((Date.parse(r.endAt) - Date.parse(r.startAt)) / 60000) }, { key: "reason", header: "Reason", accessor: r => <span className="whitespace-pre-line">{r.reason}</span> }, ...(allowed ? [{ key: "action", header: "Actions", accessor: (r: PlannedDowntime) => <ActionButton kind="delete" label="Delete downtime plan" disabled={action.busy} onClick={() => void remove(r)} /> }] : [])]} />
    <Modal isOpen={open && allowed} onClose={close} className="mx-4 max-h-[90vh] max-w-2xl overflow-y-auto p-6">
      <div role="dialog" aria-modal="true" aria-labelledby="downtime-plan-title" className="space-y-5"><h2 id="downtime-plan-title" className="text-lg font-semibold">Add Downtime Schedule</h2>{error && <Notice error>{error}</Notice>}
        <p className="text-sm text-gray-500">Add downtime before creating the production plan. Times must fall within the selected shift.</p>
        {!masters.downtimeTypes.some(item => item.category === "PLANNED") && <Notice>Configure at least one planned downtime type in Configuration → Downtime types.</Notice>}
        <div className="grid gap-4 sm:grid-cols-2"><DateField label="Date" value={date} onChange={setDate} /><SelectField label="Location" value={formLocation} onChange={value => { setFormLocation(value); setMachine(""); }} options={[{ value: "0", label: "Not assigned" }, ...options(masters.locations)]} placeholder="All locations" /><SelectField label="Machine / line" value={machine} onChange={setMachine} options={options(masters.machines.filter(item => matchesLocation(item.id, formLocation)))} /><SelectField label="Shift" value={shift} onChange={setShift} options={options(masters.shifts)} /><SelectField label="Planned downtime type" value={type} onChange={setType} options={options(masters.downtimeTypes.filter(x => x.category === "PLANNED"))} /><Field label="Start" type="datetime-local" value={start} onChange={setStart} step={60} /><Field label="End" type="datetime-local" value={end} onChange={setEnd} step={60} /></div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Reason<textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={500} rows={3} placeholder="Enter the reason for downtime" className="mt-2 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-3 text-sm text-gray-800 shadow-theme-xs outline-none focus:border-brand-400 focus:ring-3 focus:ring-brand-400/20 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90" /></label><div className="flex justify-end gap-3"><Button size="sm" disabled={action.busy || !date || !machine || !shift || !type || !start || !end || !reason.trim() || end <= start} onClick={() => void save()}>Save downtime plan</Button></div>
      </div>
    </Modal>
  </>;
}
