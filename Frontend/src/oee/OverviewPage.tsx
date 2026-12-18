"use client";
import { ActionButton } from "./ActionIcon";
import DashboardCharts from "./DashboardCharts";
import { ProductionDetailsModal } from "./ProductionDetails";
import Link from "next/link";
import { Modal } from "@/components/ui/modal";
import { useEffect, useState } from "react";
import { Button, ComponentCard, DateField, Metrics, Notice, Page, Records, SelectField, Status, localDate, number, options, locationOptions, machinesForLocation, request, useReport, type Downtime , machineLocation, machineName } from "./shared";

export default function OverviewPage() {
  const report = useReport({ from: localDate(), to: localDate() });
  const [taskIndex, setTaskIndex] = useState<number | null>(null);
  const [showOeeInfo, setShowOeeInfo] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [events, setEvents] = useState<{ query: string; rows: Downtime[]; error: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    request<Downtime[]>(`/workflow/downtimes?${report.query}`, "GET", undefined, controller.signal)
      .then(rows => setEvents({ query: report.query, rows, error: "" }))
      .catch(error => { if (!controller.signal.aborted) setEvents({ query: report.query, rows: [], error: error.message }); });
    return () => controller.abort();
  }, [report.query, report.refreshKey]);
  const currentEvents = events?.query === report.query ? events : null;
  const active = report.rows.filter(r => !r.plan.schedule?.offProduction);
  const waitingResults = active.filter(r => r.plan.productionCompletedAt && r.plan.status === "DRAFT");
  const pending = report.rows.filter(r => r.plan.status === "PENDING");
  const provisional = active.some(r => r.plan.status !== "APPROVED");
  const dateQuery = new URLSearchParams({ date: report.filters.from, machineId: report.filters.machineId, locationId: report.filters.locationId });
  const tasks = [
    { label: "Finish production", color: "border-sky-300 bg-sky-100 text-sky-950 hover:bg-sky-200 dark:border-sky-700 dark:bg-sky-900/50 dark:text-sky-100 dark:hover:bg-sky-800/60", count: active.filter(r => !r.plan.productionCompletedAt).length, path: `/operator?${dateQuery}` },
    { label: "Enter results", color: "border-emerald-300 bg-emerald-100 text-emerald-950 hover:bg-emerald-200 dark:border-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-100 dark:hover:bg-emerald-800/60", count: waitingResults.length, path: `/quality?${dateQuery}&status=DRAFT` },
    { label: "Verify downtime", color: "border-amber-300 bg-amber-100 text-amber-950 hover:bg-amber-200 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-100 dark:hover:bg-amber-800/60", count: currentEvents && !currentEvents.error ? currentEvents.rows.filter(d => !d.verified).length : null, path: `/operator?${dateQuery}` },
    { label: "Approve reports", color: "border-violet-300 bg-violet-100 text-violet-950 hover:bg-violet-200 dark:border-violet-700 dark:bg-violet-900/50 dark:text-violet-100 dark:hover:bg-violet-800/60", count: pending.length, path: `/approvals?${dateQuery}` },
  ];
  const taskGuides = [
    { destination: "Operator Workstation", instruction: "Open a production plan, check its downtime records, then select Finish production.", action: "Open production" },
    { destination: "Production Results", instruction: "Enter total production and rejects, then save a draft or submit for approval.", action: "Enter results" },
    { destination: "Operator Workstation", instruction: "Review the unverified events in Downtime records, then use Verify downtime. Verification requires management access.", action: "Review downtime" },
    { destination: "Approvals", instruction: "Review the production report and downtime, then approve or return it with a correction note. Approval requires management access.", action: "Review report" },
  ];
  const taskRows = [active.filter(r => !r.plan.productionCompletedAt), waitingResults, active.filter(r => currentEvents?.rows.some(d => d.planId === r.plan.id && !d.verified)), pending];
  return <Page title="Dashboard">
    <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_auto] rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
      <div className="min-w-0"><DateField label="Date" value={report.filters.from} onChange={value => { if (value) { report.update("from", value); report.update("to", value); } }} /></div>
      <div className="min-w-0"><SelectField label="Location" value={report.filters.locationId} onChange={v => report.update("locationId", v)} options={locationOptions(report.masters)} placeholder="All locations" /></div><div className="min-w-0"><SelectField label="Machine / line" value={report.filters.machineId} onChange={v => report.update("machineId", v)} options={options(machinesForLocation(report.masters, report.filters.locationId))} placeholder="All machines" /></div>
      <div className="min-w-0"><SelectField label="Product" value={report.filters.productId} onChange={v => report.update("productId", v)} options={options(report.masters.products)} placeholder="All products" /></div>
      <Button size="sm" variant="outline" className="h-11 sm:col-span-2 sm:justify-self-end xl:col-span-1" disabled={report.loading} onClick={report.refresh}>Refresh</Button>
    </div>
    {report.error && <Notice error>{report.error}</Notice>}
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Shift OEE</h2>{!report.loading && !report.error && active.length > 0 && provisional ? <button type="button" aria-expanded={showOeeInfo} aria-controls="provisional-oee-info" onClick={() => setShowOeeInfo(value => !value)} className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium text-amber-800 transition-colors hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:text-amber-300 dark:hover:bg-amber-500/10"><span className="size-2 rounded-full bg-amber-500" aria-hidden="true" />Provisional OEE<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className={`size-4 transition-transform ${showOeeInfo ? "rotate-180" : ""}`}><path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg></button> : <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">{report.loading ? "Loading…" : report.error ? "Unavailable" : !active.length ? "No production" : "Approved reports"}</span>}</div>
    {!report.loading && !report.error && active.length > 0 && provisional && showOeeInfo && <div id="provisional-oee-info" className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm leading-6 text-gray-700 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-gray-200"><svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="mt-1 size-4 shrink-0 text-amber-600 dark:text-amber-400"><circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.5"/><path d="M10 9v4M10 6.5h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg><p>Includes reports awaiting approval. OEE may change as results and downtime are verified.</p></div>}
    <Metrics summary={report.summary} rows={report.rows} loading={report.loading} />
    {report.summary?.unit === "mixed" && <Notice>Select one product to view Quality and OEE across matching units.</Notice>}
    <div className="grid gap-4 sm:grid-cols-3">{[{ label: "Planned production", value: report.summary?.plannedMinutes, color: "border-sky-300 bg-sky-100 text-sky-950 dark:border-sky-700 dark:bg-sky-900/50 dark:text-sky-100" }, { label: "Verified downtime", value: report.summary?.downtimeMinutes, color: "border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-100" }, { label: "Run time", value: report.summary?.runMinutes, color: "border-emerald-300 bg-emerald-100 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-100" }].map(({ label, value, color }) => <div key={label} className={`rounded-xl border p-5 ${color}`}><p className="text-sm font-medium">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{report.loading ? "\u2014" : number(value)} <span className="text-sm font-normal">min</span></p></div>)}</div>
    <DashboardCharts rows={report.error ? [] : report.rows} events={currentEvents?.rows ?? []} masters={report.masters} loading={report.loading} eventsLoading={!currentEvents} eventsError={currentEvents?.error ?? ""} />
    <ComponentCard title="Shift Tasks">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{tasks.map((task, index) => {
        const unavailable = report.loading || !!report.error || task.count == null;
        return <button key={task.label} type="button" disabled={unavailable} onClick={() => setTaskIndex(index)} className={`flex flex-col gap-3 rounded-xl border p-4 text-left transition-colors disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${task.color}`}>
          <span className="flex w-full items-center justify-between gap-3"><span className="text-sm font-semibold">{task.label}</span><span className="text-xl font-semibold tabular-nums">{unavailable ? "..." : number(task.count)}</span></span>
          <span className="mt-auto flex w-full items-center justify-between border-t border-current/15 pt-3 text-xs font-semibold"><span>{unavailable ? "Loading tasks" : task.count ? "View pending tasks" : "No pending tasks"}</span><span aria-hidden="true">&rarr;</span></span>
          <span className="text-xs opacity-75">Opens: {taskGuides[index].destination}</span>
        </button>;
      })}</div>
      {currentEvents?.error && <Notice error>{currentEvents.error}</Notice>}
    </ComponentCard>
    <Modal isOpen={taskIndex !== null} onClose={() => setTaskIndex(null)} className="mx-4 max-h-[85vh] max-w-3xl overflow-y-auto p-6">
      {taskIndex !== null && <div className="space-y-5">
        <div className="pr-12"><h2 className="text-lg font-semibold">{tasks[taskIndex].label}</h2><p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{taskGuides[taskIndex].instruction}</p><p className="mt-2 text-xs text-gray-500">Date: {report.filters.from} | Destination: {taskGuides[taskIndex].destination}</p></div>
        {taskRows[taskIndex].length === 0 ? <Notice>No pending tasks match the current Dashboard filters.</Notice> : <div className="space-y-3">{taskRows[taskIndex].map(row => {
          const query = new URLSearchParams({ date: row.plan.date.slice(0, 10), machineId: String(row.plan.machineId), plan: String(row.plan.id) });
          if (taskIndex === 1) query.set("status", "DRAFT");
          const destination = taskIndex === 1 ? "/quality" : taskIndex === 3 ? "/approvals" : "/operator";
          return <div key={row.plan.id} className="flex flex-col gap-3 rounded-xl border border-gray-200 p-4 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{row.machine}</p><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{row.shift} | {row.product}</p>{taskIndex === 2 && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">{currentEvents?.rows.filter(d => d.planId === row.plan.id && !d.verified).length} events awaiting verification</p>}</div><Link href={`${destination}?${query}`} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-brand-500 px-4 text-sm font-semibold text-brand-600 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/10">{taskGuides[taskIndex].action}<span aria-hidden="true">&rarr;</span></Link></div>;
        })}</div>}
      </div>}
    </Modal>
    <Records title="Production Plans" rows={report.rows} loading={report.loading} minWidth="760px" columns={[
      { key: "location", header: "Location", accessor: r => machineLocation(report.masters, r.plan.machineId) }, { key: "machine", header: "Machine / line", accessor: r => machineName(report.masters, r.plan.machineId, r.machine) }, { key: "shift", header: "Shift" }, { key: "product", header: "Product" },
      { key: "production", header: "Production", accessor: r => r.plan.schedule?.offProduction ? "Not scheduled" : r.plan.productionCompletedAt ? "Finished" : "Not finished" },
      { key: "status", header: "Report", align: "center", accessor: r => <Status value={r.plan.status} /> },
      { key: "action", header: "Action", accessor: r => <ActionButton kind="view" label="View production details" onClick={() => setSelectedPlanId(r.plan.id)} /> },
    ]} />
    <ProductionDetailsModal row={report.rows.find(r => r.plan.id === selectedPlanId)} refresh={report.refresh} onClose={() => setSelectedPlanId(null)} />
  </Page>;
}
