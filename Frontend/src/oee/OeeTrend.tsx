"use client";

import dynamic from "next/dynamic";
import type { ApexOptions } from "apexcharts";
import { ComponentCard, type Row } from "./shared";

const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });

export default function OeeTrend({ rows }: { rows: Row[] }) {
  const points = [...rows].sort((a, b) => a.plan.date.localeCompare(b.plan.date) || a.plan.id - b.plan.id).slice(-90);
  const options: ApexOptions = {
    chart: { toolbar: { show: false }, fontFamily: "Outfit, sans-serif", animations: { enabled: false } },
    colors: ["#d85e00", "#0284c7", "#a16207", "#059669"],
    stroke: { width: 2, curve: "straight" }, dataLabels: { enabled: false },
    xaxis: { categories: points.map(r => `${r.plan.date.slice(0, 10)} · ${r.machine} · ${r.shift}`), labels: { show: false } },
    yaxis: { min: 0, labels: { formatter: value => `${Math.round(value)}%` } },
    tooltip: { y: { formatter: value => value == null ? "—" : `${value.toFixed(2)}%` } },
    legend: { position: "top" }, grid: { borderColor: "#e4e7ec" },
  };
  const series = (["oee", "availability", "performance", "quality"] as const).map(key => ({
    name: key === "oee" ? "OEE" : key[0].toUpperCase() + key.slice(1),
    data: points.map(row => row[key] == null ? null : Number((row[key]! * 100).toFixed(2))),
  }));
  return <ComponentCard title="OEE Trend" desc="Latest 90 shifts.">{points.length ? <Chart type="line" height={300} options={options} series={series} /> : <p className="py-8 text-center text-sm text-gray-500">No shift results.</p>}</ComponentCard>;
}
