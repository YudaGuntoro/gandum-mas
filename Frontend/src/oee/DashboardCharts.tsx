"use client";

import dynamic from "next/dynamic";
import type { ApexOptions } from "apexcharts";
import { ComponentCard, number, type Downtime, type Masters, type Row } from "./shared";

const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });
const common: ApexOptions = {
  chart: { fontFamily: "Outfit, sans-serif", toolbar: { show: false }, animations: { enabled: false } },
  dataLabels: { enabled: false },
  grid: { borderColor: "#e4e7ec" },
  legend: { position: "bottom" },
  noData: { text: "No data available" },
};

export default function DashboardCharts({ rows, events, masters, loading, eventsLoading, eventsError }: { rows: Row[]; events: Downtime[]; masters: Masters; loading: boolean; eventsLoading: boolean; eventsError: string }) {
  const shifts = rows.filter(row => !row.plan.schedule?.offProduction).sort((a, b) => a.machine.localeCompare(b.machine) || a.shift.localeCompare(b.shift));
  const categories = shifts.map(row => `${row.shift} · ${row.machine}`);
  const series = (["availability", "performance", "quality", "oee"] as const).map(key => ({
    name: key === "oee" ? "OEE" : key[0].toUpperCase() + key.slice(1),
    data: shifts.map(row => row[key] == null ? null : Number((row[key]! * 100).toFixed(2))),
  }));
  const grouped = Object.entries(events.reduce<Record<string, { verified: number; pending: number }>>((acc, event) => {
    const name = masters.downtimeTypes.find(type => type.id === event.downtimeTypeId)?.name ?? "Unknown";
    const group = acc[name] ??= { verified: 0, pending: 0 };
    group[event.verified ? "verified" : "pending"] += event.durationMinutes;
    return acc;
  }, {})).sort((a, b) => (b[1].verified + b[1].pending) - (a[1].verified + a[1].pending));
  const downtimeOptions: ApexOptions = {
    ...common, colors: ["#d85e00", "#fdb022"],
    chart: { ...common.chart, stacked: true },
    plotOptions: { bar: { horizontal: true, borderRadius: 3, barHeight: "60%" } },
    xaxis: { categories: grouped.map(([name]) => name), title: { text: "Minutes" } },
    tooltip: { y: { formatter: value => `${number(value)} min` } },
  };
  const oeeOptions: ApexOptions = {
    ...common, colors: ["#0284c7", "#d99a19", "#059669", "#d85e00"],
    plotOptions: { bar: { borderRadius: 3, columnWidth: "65%" } },
    xaxis: { categories, labels: { rotate: -25, trim: true } },
    yaxis: { min: 0, labels: { formatter: value => `${Math.round(value)}%` } },
    tooltip: { y: { formatter: value => value == null ? "—" : `${value.toFixed(2)}%` } },
  };
  return <div className="grid min-w-0 items-stretch gap-5 xl:grid-cols-2">
    <ComponentCard title="OEE by Shift" className="min-w-0"><p className="text-sm text-gray-500 dark:text-gray-400">Includes unfinished reports when shown as provisional.</p>{loading ? <p className="py-12 text-center text-sm text-gray-500">Loading chart…</p> : series.some(item => item.data.some(value => value !== null)) ? <Chart type="bar" height={320} options={oeeOptions} series={series} /> : <p className="py-12 text-center text-sm text-gray-500">No OEE data for the selected filters.</p>}</ComponentCard>
    <ComponentCard title="Downtime by Category" className="min-w-0"><p className="text-sm text-gray-500 dark:text-gray-400">Recorded downtime, including events awaiting verification.</p>{eventsError ? <p role="alert" className="py-12 text-center text-sm text-error-600 dark:text-error-400">Unable to load downtime chart.</p> : eventsLoading ? <p className="py-12 text-center text-sm text-gray-500">Loading chart…</p> : grouped.length ? <Chart type="bar" height={Math.max(320, grouped.length * 42 + 130)} options={downtimeOptions} series={[{ name: "Verified", data: grouped.map(([, item]) => Number(item.verified.toFixed(2))) }, { name: "Awaiting verification", data: grouped.map(([, item]) => Number(item.pending.toFixed(2))) }]} /> : <p className="py-12 text-center text-sm text-gray-500">No downtime for the selected filters.</p>}</ComponentCard>
  </div>;
}
