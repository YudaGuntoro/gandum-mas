"use client";

import dynamic from "next/dynamic";
import type { ApexOptions } from "apexcharts";
import { ComponentCard, number, type Downtime, type Masters, type Row } from "./shared";

const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });
const colors = ["#d85e00", "#172a40", "#d99a43", "#9aa8b8", "#5f7b69", "#9b6451"];
const common: ApexOptions = { chart: { fontFamily: "Outfit, sans-serif", toolbar: { show: false }, animations: { enabled: false } }, colors, dataLabels: { enabled: false }, grid: { borderColor: "#e4e7ec" }, noData: { text: "No data available" }, legend: { position: "bottom" } };

export default function ReportCharts({ kind, rows, downs, masters }: { kind: string; rows: Row[]; downs: Downtime[]; masters: Masters }) {
  const grouped = Object.entries(downs.reduce<Record<string, { minutes: number; count: number }>>((result, item) => {
    const name = masters.downtimeTypes.find(type => type.id === item.downtimeTypeId)?.name || "Unknown";
    result[name] ??= { minutes: 0, count: 0 };
    result[name].minutes += item.durationMinutes; result[name].count += 1; return result;
  }, {})).sort((a, b) => b[1].minutes - a[1].minutes);
  const byDate = Object.entries(rows.reduce<Record<string, { total: number; good: number; units: Set<string> }>>((result, row) => {
    const date = row.plan.date.slice(0, 10); result[date] ??= { total: 0, good: 0, units: new Set() };
    result[date].total += row.plan.totalCount; result[date].good += row.plan.goodCount; result[date].units.add(row.plan.unit); return result;
  }, {})).sort(([a], [b]) => a.localeCompare(b)).slice(-31);
  const units = new Set(rows.map(row => row.plan.unit));
  const statuses = [["Draft", "DRAFT"], ["Pending", "PENDING"], ["Approved", "APPROVED"], ["Rejected", "REJECTED"]] as const;
  const statusCounts = statuses.map(([, key]) => rows.filter(row => row.plan.status === key).length);

  if (kind === "downtime") return <div className="grid gap-6 xl:grid-cols-2">
    <ComponentCard title="Downtime duration by type" desc="All events matching the filters, including those awaiting verification.">{grouped.length ? <Chart type="bar" height={300} options={{ ...common, plotOptions: { bar: { horizontal: true, borderRadius: 4 } }, xaxis: { categories: grouped.map(([name]) => name), title: { text: "Minutes" } }, tooltip: { y: { formatter: value => `${number(value)} minutes` } } }} series={[{ name: "Duration", data: grouped.map(([, data]) => Number(data.minutes.toFixed(2))) }]} /> : <p className="py-10 text-center text-sm text-gray-500">No downtime events available.</p>}</ComponentCard>
    <ComponentCard title="Events by type">{grouped.length ? <Chart type="donut" height={300} options={{ ...common, labels: grouped.map(([name]) => name), tooltip: { y: { formatter: value => `${number(value)} events` } } }} series={grouped.map(([, data]) => data.count)} /> : <p className="py-10 text-center text-sm text-gray-500">No downtime events available.</p>}</ComponentCard>
  </div>;

  if (kind === "quality") return <div className="grid gap-6 xl:grid-cols-2">
    <ComponentCard title="Daily quality trend" desc="Dates with mixed units are excluded.">{byDate.some(([, v]) => v.total > 0 && v.units.size === 1) ? <Chart type="line" height={300} options={{ ...common, stroke: { curve: "straight", width: 3 }, xaxis: { categories: byDate.map(([date]) => date) }, yaxis: { min: 0, max: 100, labels: { formatter: value => `${value.toFixed(0)}%` } }, tooltip: { y: { formatter: value => `${value.toFixed(2)}%` } } }} series={[{ name: "Quality", data: byDate.map(([, v]) => v.total > 0 && v.units.size === 1 ? Number((v.good / v.total * 100).toFixed(2)) : null) }]} /> : <p className="py-10 text-center text-sm text-gray-500">Insufficient data to calculate quality.</p>}</ComponentCard>
    <ComponentCard title="Good output and rejects" desc="Select one product when units differ.">{units.size > 1 ? <p className="py-10 text-center text-sm text-gray-500">Mixed units. Select one product to view the comparison.</p> : rows.length && rows.some(r => r.plan.totalCount > 0) ? <Chart type="donut" height={300} options={{ ...common, labels: ["Good output", "Reject"], tooltip: { y: { formatter: value => `${number(value)} ${[...units][0] || "unit"}` } } }} series={[rows.reduce((sum, row) => sum + row.plan.goodCount, 0), rows.reduce((sum, row) => sum + row.plan.totalCount - row.plan.goodCount, 0)]} /> : <p className="py-10 text-center text-sm text-gray-500">No production results available.</p>}</ComponentCard>
  </div>;

  if (kind === "approval") return <ComponentCard title="Report status distribution">{rows.length ? <Chart type="donut" height={300} options={{ ...common, labels: statuses.map(([label]) => label), tooltip: { y: { formatter: value => `${number(value)} reports` } } }} series={statusCounts} /> : <p className="py-10 text-center text-sm text-gray-500">No reports available to display.</p>}</ComponentCard>;

  if (kind === "performance" || kind === "calculation") {
    const byMachine = Object.entries(rows.reduce<Record<string, { planned: number; down: number; ideal: number; total: number; good: number; units: Set<string> }>>((result, row) => {
      const item = result[row.machine] ??= { planned: 0, down: 0, ideal: 0, total: 0, good: 0, units: new Set() };
      item.planned += row.plan.plannedMinutes; item.down += row.downtimeMinutes; item.ideal += row.plan.idealCycleSeconds * row.plan.totalCount; item.total += row.plan.totalCount; item.good += row.plan.goodCount; item.units.add(row.plan.unit); return result;
    }, {})).sort(([a], [b]) => a.localeCompare(b));
    const values = byMachine.map(([, x]) => { const run = x.planned - x.down; return x.planned > 0 && run > 0 && x.total > 0 && x.units.size === 1 ? Number(((run / x.planned) * (x.ideal / 60 / run) * (x.good / x.total) * 100).toFixed(2)) : null; });
    return <ComponentCard title="OEE by machine / line" desc="Grouped by machine.">{values.some(v => v !== null) ? <Chart type="bar" height={300} options={{ ...common, plotOptions: { bar: { borderRadius: 4, columnWidth: "45%" } }, xaxis: { categories: byMachine.map(([name]) => name) }, yaxis: { min: 0, labels: { formatter: value => `${value.toFixed(0)}%` } }, tooltip: { y: { formatter: value => `${value.toFixed(2)}%` } } }} series={[{ name: "OEE", data: values }]} /> : <p className="py-10 text-center text-sm text-gray-500">Insufficient data to calculate machine OEE for these filters.</p>}</ComponentCard>;
  }
  return null;
}
