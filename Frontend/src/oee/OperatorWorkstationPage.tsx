"use client";
import { confirmAction } from "@/components/common/ConfirmationHost";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ComponentCard, DateField, Notice, Page, SelectField, options, permissions, useReport, locationOptions, machinesForLocation, localDate } from "./shared";
import { ShiftContext } from "./ProductionDetails";
import OperatorWorkspace from "./OperatorWorkspace";

type Props = { initialPlan?: string; initialDate?: string; initialMachine?: string; initialShift?: string; initialStatus?: string; initialLocation?: string };
const subscribeDate = () => () => {};
const serverDate = () => "";

export default function OperatorWorkstationPage(props: Props) {
  const today = useSyncExternalStore(subscribeDate, localDate, serverDate);
  if (!props.initialDate && !props.initialPlan && !today) return <Page title="Operator Workstation"><p className="text-sm text-gray-500">Loading production...</p></Page>;
  const date = props.initialDate || (props.initialPlan ? "" : today);
  return <OperatorWorkstation initialPlan={props.initialPlan} initialDate={date} initialMachine={props.initialMachine} initialShift={props.initialShift} initialStatus={props.initialStatus} initialLocation={props.initialLocation} />;
}

function OperatorWorkstation({ initialPlan = "", initialDate = "", initialMachine = "", initialShift = "", initialStatus = "", initialLocation = "" }: Props) {
  const report = useReport({ from: initialDate, to: initialDate, machineId: initialMachine, shiftId: initialShift, status: initialStatus, locationId: initialLocation });
  const router = useRouter();
  const [planId, setPlanId] = useState(initialPlan);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const row = report.rows.find(item => String(item.plan.id) === planId);
  const access = permissions();

  async function canChange() {
    if (busy) return false;
    return !dirty || await confirmAction("Discard this unsaved downtime entry?");
  }
  async function changeFilter(key: "from" | "machineId" | "shiftId" | "locationId", value: string) {
    if (!await canChange()) return;
    setPlanId(""); setDirty(false);
    report.update(key, value);
    if (key === "from") report.update("to", value);
    const query = new URLSearchParams();
    const date = key === "from" ? value : report.filters.from;
    const machine = key === "machineId" ? value : key === "locationId" ? "" : report.filters.machineId;
    const location = key === "locationId" ? value : report.filters.locationId;
    const shift = key === "shiftId" ? value : report.filters.shiftId;
    if (date) query.set("date", date);
    if (machine) query.set("machineId", machine);
    if (location) query.set("locationId", location);
    if (shift) query.set("shiftId", shift);
    if (report.filters.status) query.set("status", report.filters.status);
    // Filters are kept in the current page; the URL must not retain a previous plan.
    window.history.replaceState(null, "", `/operator${query.size ? `?${query}` : ""}`);
  }
  async function selectPlan(value: string) {
    if (!await canChange()) return;
    setPlanId(value); setDirty(false);
    const query = new URLSearchParams(window.location.search);
    if (value) query.set("plan", value); else query.delete("plan");
    window.history.replaceState(null, "", `/operator${query.size ? `?${query}` : ""}`);
  }

  return <Page title="Operator Workstation">
    <ComponentCard title="Select Production">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <fieldset disabled={busy} className="min-w-0"><DateField label="Date" value={report.filters.from} onChange={value => changeFilter("from", value)} /></fieldset>
        <SelectField label="Location" value={report.filters.locationId} onChange={value => changeFilter("locationId", value)} options={locationOptions(report.masters)} placeholder="All locations" disabled={busy} />
        <SelectField label="Machine / line" value={report.filters.machineId} onChange={value => changeFilter("machineId", value)} options={options(machinesForLocation(report.masters, report.filters.locationId))} placeholder="All machines" disabled={busy} />
        <SelectField label="Shift" value={report.filters.shiftId} onChange={value => changeFilter("shiftId", value)} options={options(report.masters.shifts)} placeholder="All shifts" disabled={busy} />
      </div>
      <SelectField label="Production plan" value={planId} onChange={selectPlan} disabled={busy || report.loading} placeholder={report.loading ? "Loading production…" : "Select production"} options={report.rows.map(item => ({ value: String(item.plan.id), label: `${item.plan.date.slice(0, 10)} · ${item.machine} · ${item.shift} · ${item.product}${item.plan.schedule?.offProduction ? " · OFF" : item.plan.productionCompletedAt ? " · Finished" : ""}` }))} />
      {report.filters.status && <button type="button" disabled={busy} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-300" onClick={async () => { if (await canChange()) { setPlanId(""); setDirty(false); report.update("status", ""); router.replace("/operator"); } }}>Show all report statuses</button>}
    </ComponentCard>
    {report.error && <Notice error>{report.error}</Notice>}
    {!report.loading && !report.error && !row && <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center dark:border-gray-700 dark:bg-gray-900"><h2 className="text-lg font-semibold">{report.rows.length ? "Select a production plan to begin" : "No production scheduled"}</h2><p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{report.rows.length ? "Record problems and unplanned downtime for the selected shift." : "Change the date or machine to find a shift."}</p>{!report.rows.length && access.manage && <Link className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600" href="/planner">Open Planning</Link>}</div>}
    {row && <><ShiftContext row={row} showReviewNote={false} /><OperatorWorkspace key={row.plan.id} row={row} masters={report.masters} refresh={report.refresh} onDirtyChange={setDirty} onBusyChange={setBusy} /></>}
  </Page>;
}
