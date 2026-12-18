"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { ApexOptions } from "apexcharts";
import { dailyAnalytics, downtimePareto } from "./analyticsData";
import { ComponentCard, ExportButton, Metrics, Notice, Page, Records, ReportFilters, number, percent, request, useReport, type Downtime } from "./shared";
const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });
const base: ApexOptions = { chart: { fontFamily: "Outfit, sans-serif", toolbar: { show: false }, animations: { enabled: false } }, dataLabels: { enabled: false }, grid: { borderColor: "#e4e7ec" }, legend: { position: "top", labels: { colors: "#667085" } }, noData: { text: "No data available" } };
const formatPercent = (value: number) => `${number(value)}%`;

export default function AnalyticalReportPage() {
  const report = useReport({ status: "APPROVED" });
  const [events, setEvents] = useState<{ query: string; rows: Downtime[]; error: string } | null>(null);
  useEffect(() => { const abort = new AbortController(); request<Downtime[]>(`/workflow/downtimes?${report.query}`, "GET", undefined, abort.signal).then(rows => setEvents({ query: report.query, rows, error: "" })).catch(e => { if (!abort.signal.aborted) setEvents({ query: report.query, rows: [], error: e.message }); }); return () => abort.abort(); }, [report.query]);
  const current = events?.query === report.query ? events : null;
  const daily = useMemo(() => dailyAnalytics(report.rows), [report.rows]);
  const pareto = useMemo(() => downtimePareto(current?.rows ?? [], report.masters.downtimeTypes), [current, report.masters.downtimeTypes]);
  const points = daily.slice(-90); const dates = points.map(row => row.date);
  const dailyMaximum = Math.max(100, Math.ceil(Math.max(0, ...points.map(row => (row.oee ?? 0) * 100)) * 1.1 / 10) * 10);
  const dailyOptions: ApexOptions = { ...base, colors: ["#d85e00"], plotOptions: { bar: { borderRadius: 4, columnWidth: "55%", dataLabels: { position: "top" } } }, dataLabels: { enabled: true, formatter: value => value == null ? "" : `${Number(value).toFixed(2)}%`, offsetY: -20, style: { fontSize: "11px", fontWeight: 500, colors: ["#344054"] }, background: { enabled: false } }, xaxis: { categories: dates, labels: { rotate: -45, style: { colors: "#667085" } } }, yaxis: { min: 0, max: dailyMaximum, labels: { formatter: formatPercent } }, tooltip: { y: { formatter: formatPercent } } };
  const lineOptions: ApexOptions = { ...base, colors: ["#0284c7", "#d97706", "#059669"], stroke: { curve: "straight", width: 3 }, markers: { size: 3 }, xaxis: { categories: dates, labels: { rotate: -45, style: { colors: "#667085" } } }, yaxis: { min: 0, labels: { formatter: formatPercent } }, tooltip: { y: { formatter: formatPercent } } };
  const paretoOptions: ApexOptions = { ...base, colors: ["#d85e00", "#0284c7"], stroke: { width: [0, 3], curve: "straight" }, markers: { size: [0, 4] }, plotOptions: { bar: { borderRadius: 4, columnWidth: "50%" } }, xaxis: { categories: pareto.map(row => row.name), labels: { style: { colors: "#667085" } } }, yaxis: [{ seriesName: "Downtime", min: 0, title: { text: "Downtime (hours)" }, labels: { formatter: value => number(value) } }, { seriesName: "Cumulative", opposite: true, min: 0, max: 100, title: { text: "Cumulative (%)" }, labels: { formatter: formatPercent } }], tooltip: { shared: true, intersect: false, y: [{ formatter: value => `${number(value)} hours` }, { formatter: formatPercent }] } };
  const toPercent = (value: number | null) => value === null ? null : Number((value * 100).toFixed(4));
  const loading = report.loading || !current;
  return <Page title="Analytical Report">
    <ReportFilters report={report} showStatus />
    <div className="flex justify-end"><ExportButton kind="analytics" query={report.query} planningStyle disabled={report.loading || !current || !!report.error || !!current.error} /></div>
    {report.error && <Notice error>{report.error}</Notice>}{current?.error && <Notice error>{current.error}</Notice>}
    {report.filters.status !== "APPROVED" && <Notice>Results include selected report statuses and may change before approval.</Notice>}
    {report.summary?.unit === "mixed" && <Notice>Mixed units are not combined for aggregate Quality and OEE. Select a product for comparable totals.</Notice>}
    <Metrics summary={report.summary} rows={report.rows} loading={report.loading} />
    <ComponentCard title="Daily OEE" desc="Daily OEE calculated from the underlying production and time totals. Latest 90 days with production plans.">{!report.loading && points.some(row => row.oee !== null) ? <div className="overflow-x-auto"><div style={{ minWidth: `${Math.max(0, points.length * 64)}px` }}><Chart type="bar" height={320} options={dailyOptions} series={[{ name: "OEE", data: points.map(row => toPercent(row.oee)) }]} /></div></div> : <p className="py-10 text-center text-sm text-gray-500">{report.loading ? "Loading..." : "No daily OEE available for the selected filters."}</p>}</ComponentCard>
    <ComponentCard title="OEE component trends" desc="Daily Availability, Performance and Quality. Quality is unavailable on days with mixed units.">{!report.loading && points.length ? <Chart type="line" height={320} options={lineOptions} series={(["availability", "performance", "quality"] as const).map(key => ({ name: key[0].toUpperCase() + key.slice(1), data: points.map(row => toPercent(row[key])) }))} /> : <p className="py-10 text-center text-sm text-gray-500">{report.loading ? "Loading..." : "No production plans for the selected filters."}</p>}</ComponentCard>
    <ComponentCard title="Downtime Pareto" desc="Verified downtime counted for OEE, sorted by duration; line shows cumulative percentage.">{!loading && !report.error && !current?.error && pareto.length ? <Chart type="line" height={340} options={paretoOptions} series={[{ name: "Downtime", type: "column", data: pareto.map(row => Number((row.minutes / 60).toFixed(4))) }, { name: "Cumulative", type: "line", data: pareto.map(row => Number(row.cumulative.toFixed(2))) }]} /> : <p className="py-10 text-center text-sm text-gray-500">{loading ? "Loading..." : current?.error || report.error ? "Unable to load downtime data." : "No verified OEE downtime for the selected filters."}</p>}</ComponentCard>
    <Records title="Daily OEE summary" rows={[...daily].reverse()} loading={report.loading} columns={[{ key: "date", header: "Date" }, { key: "plans", header: "Plans" }, { key: "availability", header: "Availability", accessor: r => percent(r.availability) }, { key: "performance", header: "Performance", accessor: r => percent(r.performance) }, { key: "quality", header: "Quality", accessor: r => percent(r.quality) }, { key: "oee", header: "OEE", accessor: r => percent(r.oee) }]} />
    <p className="text-sm text-gray-500 dark:text-gray-400">Daily results use the plan date. Charts show the latest 90 dates; the table includes all matching dates. OFF Production plans are excluded from daily trends.</p>
  </Page>;
}
