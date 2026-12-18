"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { ApexOptions } from "apexcharts";
import { ComponentCard, ExportButton, Notice, Page, Records, ReportFilters, number, request, useReport, type Downtime , machineLocation, machineName } from "./shared";

const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });
const chartColors = ["#e35d00", "#0284c7", "#059669", "#8b5cf6", "#d97706", "#64748b", "#db2777", "#0d9488"];
const chartBase: ApexOptions = { chart: { fontFamily: "Outfit, sans-serif", toolbar: { show: false }, animations: { enabled: false } }, colors: chartColors, dataLabels: { enabled: false }, grid: { borderColor: "#e4e7ec" }, legend: { position: "bottom", labels: { colors: "#667085" } } };

type AssetReliability = { id: number; machine: string; plans: number; planned: number; run: number; failures: number; downtime: number; repairMinutes: number; repairs: number; mtbf: number | null; mttr: number | null };

export default function ReliabilityReportPage() {
  const report = useReport({ status: "APPROVED" });
  const [events, setEvents] = useState<{ query: string; rows: Downtime[]; error: string } | null>(null);
  const [category, setCategory] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    request<Downtime[]>(`/workflow/downtimes?${report.query}`, "GET", undefined, abort.signal)
      .then(rows => setEvents({ query: report.query, rows, error: "" }))
      .catch(error => { if (!abort.signal.aborted) setEvents({ query: report.query, rows: [], error: error.message }); });
    return () => abort.abort();
  }, [report.query]);
  const current = events?.query === report.query ? events : null;
  const types = report.masters.downtimeTypes.filter(type => type.category === "UNPLANNED");
  const rows = useMemo(() => {
    if (!current || current.error) return [];
    const byId = new Map<number, AssetReliability>();
    const planMachines = new Map<number, number>();
    for (const row of report.rows) {
      if (row.plan.schedule?.offProduction) continue;
      const asset = byId.get(row.plan.machineId) ?? { id: row.plan.machineId, machine: row.machine, plans: 0, planned: 0, run: 0, failures: 0, downtime: 0, repairMinutes: 0, repairs: 0, mtbf: null, mttr: null };
      asset.plans++; asset.planned += row.plan.plannedMinutes; asset.run += row.runMinutes;
      byId.set(asset.id, asset); planMachines.set(row.plan.id, asset.id);
    }
    const validTypes = new Set(types.filter(type => !category || String(type.id) === category).map(type => type.id));
    for (const event of current.rows) {
      const id = planMachines.get(event.planId); const asset = id === undefined ? undefined : byId.get(id);
      if (asset && event.verified && event.isMachineEvent && validTypes.has(event.downtimeTypeId)) { asset.failures++; asset.downtime += event.durationMinutes; if (event.repair) { asset.repairs++; asset.repairMinutes += (Date.parse(event.repair.repairEndAt) - Date.parse(event.repair.repairStartAt)) / 60000; } }
    }
    return [...byId.values()].map(asset => ({ ...asset, mtbf: asset.failures ? asset.run / 60 / asset.failures : null, mttr: asset.repairs ? asset.repairMinutes / 60 / asset.repairs : null })).sort((a, b) => a.machine.localeCompare(b.machine));
  }, [current, report.rows, types, category]);
  const loading = report.loading || !current;
  const totalFailures = rows.reduce((sum, row) => sum + row.failures, 0);
  return <Page title="MTBF & MTTR by Asset">
    <ReportFilters report={report} showStatus />
    <div className="flex justify-end"><ExportButton kind="reliability" query={`${report.query}${category ? `&categoryId=${encodeURIComponent(category)}` : ""}`} planningStyle disabled={report.loading || !current || !!report.error || !!current.error} /></div>
    <ComponentCard title="Failure definition" desc="Only confirmed machine-detected unplanned downtime is included. Choose a category to narrow the failure definition.">
      <label className="block max-w-md text-sm font-medium text-gray-700 dark:text-gray-300">Downtime category<select value={category} onChange={e => setCategory(e.target.value)} className="mt-2 h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900"><option value="">All unplanned categories</option>{types.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}</select></label>
      <p className="text-sm leading-6 text-gray-500 dark:text-gray-400">MTBF = recorded operating hours / failure events. Operating time uses planned production time minus all verified downtime counted for OEE. MTTR = total recorded repair hours / number of maintenance records. Events without a completed maintenance form are excluded from MTTR. Results are based only on the selected plans and filters.</p>
      {report.filters.status !== "APPROVED" && <Notice>Results include the selected report statuses and may change before approval.</Notice>}
    </ComponentCard>
    {report.error && <Notice error>{report.error}</Notice>}{current?.error && <Notice error>{current.error}</Notice>}
    <div className="grid gap-4 sm:grid-cols-3">{[{ label: "Assets with production plans", value: rows.length }, { label: "Confirmed machine events", value: totalFailures }, { label: "Selected downtime (hours)", value: rows.reduce((sum, row) => sum + row.downtime, 0) / 60 }].map(item => <div key={item.label} className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900"><p className="text-sm text-gray-500 dark:text-gray-400">{item.label}</p><p className="mt-2 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{loading || report.error || current?.error ? "—" : number(item.value)}</p></div>)}</div>
    {!report.error && !current?.error && <ReliabilityCharts rows={rows} loading={loading} />}
    <Records title="Reliability by machine / line" rows={rows} loading={loading} showSearch minWidth="900px" columns={[
      { key: "location", header: "Location", accessor: r => machineLocation(report.masters, r.id) }, { key: "machine", header: "Machine / line", accessor: r => machineName(report.masters, r.id, r.machine) }, { key: "plans", header: "Plans" }, { key: "planned", header: "Planned (hours)", accessor: r => number(r.planned / 60) }, { key: "run", header: "Operating (hours)", accessor: r => number(r.run / 60) }, { key: "failures", header: "Failures" }, { key: "downtime", header: "Failure downtime (hours)", accessor: r => number(r.downtime / 60) }, { key: "mtbf", header: "MTBF (hours)", accessor: r => number(r.mtbf) }, { key: "repairs", header: "Repairs recorded" }, { key: "mttr", header: "MTTR (hours)", accessor: r => number(r.mttr) },
    ]} />
    <p className="text-sm text-gray-500 dark:text-gray-400">MTBF requires confirmed machine events; MTTR requires a completed maintenance record. Confirmed machine downtime is used as a provisional failure event until the worker supplies failure classification. Operating time is derived from OEE records, not live telemetry.</p>
  </Page>;
}

function ReliabilityCharts({ rows, loading }: { rows: AssetReliability[]; loading: boolean }) {
  const measured = rows.filter(row => row.failures > 0 && row.mtbf !== null);
  const repaired = rows.filter(row => row.repairs > 0 && row.mttr !== null);
  const distribution = measured.filter(row => row.downtime > 0);
  const barOptions = (color: string, assets: AssetReliability[]): ApexOptions => ({ ...chartBase, colors: [color], chart: { ...chartBase.chart, type: "bar" }, plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: "48%" } }, xaxis: { categories: assets.map(row => row.machine), title: { text: "Hours" }, labels: { formatter: value => number(Number(value)), style: { colors: "#667085" } } }, yaxis: { labels: { style: { colors: "#667085" }, maxWidth: 180 } }, tooltip: { y: { formatter: value => `${number(value)} hours` } } });
  const donutOptions: ApexOptions = { ...chartBase, labels: distribution.map(row => row.machine), tooltip: { y: { formatter: value => `${number(value)} hours` } }, plotOptions: { pie: { donut: { size: "68%" } } }, stroke: { width: 2 }, legend: { ...chartBase.legend, position: "bottom" } };
  const empty = loading ? "Loading chart data..." : "No confirmed machine failure events for the selected filters.";
  return <div className="grid gap-5 xl:grid-cols-2"><ComponentCard title="MTBF by machine" desc="Recorded operating hours per confirmed machine event.">{!loading && measured.length ? <Chart type="bar" height={Math.max(240, measured.length * 45 + 100)} options={barOptions("#0284c7", measured)} series={[{ name: "MTBF", data: measured.map(row => row.mtbf) }]} /> : <p className="py-10 text-center text-sm text-gray-500">{empty}</p>}</ComponentCard><ComponentCard title="MTTR by machine" desc="Average recorded repair duration; events without repair details are excluded.">{!loading && repaired.length ? <Chart type="bar" height={Math.max(240, repaired.length * 45 + 100)} options={barOptions("#e35d00", repaired)} series={[{ name: "MTTR", data: repaired.map(row => row.mttr) }]} /> : <p className="py-10 text-center text-sm text-gray-500">{loading ? "Loading chart data..." : "No maintenance repair records for the selected filters."}</p>}</ComponentCard><div className="xl:col-span-2"><ComponentCard title="Downtime distribution by machine" desc="Share of confirmed machine-event downtime, in hours.">{!loading && distribution.length ? <Chart type="donut" height={320} options={donutOptions} series={distribution.map(row => Number((row.downtime / 60).toFixed(4)))} /> : <p className="py-10 text-center text-sm text-gray-500">{empty}</p>}</ComponentCard></div></div>;
}
