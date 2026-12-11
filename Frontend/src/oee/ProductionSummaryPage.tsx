"use client";
import { ActionButton } from "./ActionIcon";
import { useState } from "react";
import { Button, ComponentCard, ExportButton, Metrics, Notice, Page, Records, ReportFilters, Status, number, percent, useReport } from "./shared";
import { ProductionDetailsModal } from "./ProductionDetails";
import ReportCharts from "./ReportCharts";
import OeeTrend from "./OeeTrend";

export default function ProductionSummaryPage({ initialPlan = "", initialFilters = {} }: { initialPlan?: string; initialFilters?: Partial<{ from: string; to: string; machineId: string; shiftId: string; productId: string; status: string }> }) {
  const report = useReport({ status: initialPlan ? "" : "APPROVED", ...initialFilters });
  const [selectedId, setSelectedId] = useState(initialPlan);
  const [showCharts, setShowCharts] = useState(false);
  const selectedRow = report.rows.find(row => String(row.plan.id) === selectedId);
  return <Page title="OEE Report">
    <ReportFilters report={report} showStatus />
    <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm font-medium text-gray-600 dark:text-gray-300">{report.filters.status === "APPROVED" ? "Approved reports" : "Provisional · includes unapproved reports"}</span><ExportButton kind="calculation" query={report.query} disabled={report.loading || !!report.error} /></div>
    <Metrics summary={report.summary} rows={report.rows} loading={report.loading} />
    {report.summary?.unit === "mixed" && <Notice>Select one product to view Quality and OEE across matching units.</Notice>}
    <div><Button variant="outline" size="sm" onClick={() => setShowCharts(value => !value)}>{showCharts ? "Hide Charts" : "Show Charts"}</Button></div>
    {showCharts && !report.loading && <><ReportCharts kind="performance" rows={report.rows} downs={[]} masters={report.masters} /><OeeTrend rows={report.rows} /></>}
    <Records title="Shift Results" rows={report.rows} loading={report.loading} minWidth="900px" columns={[
      { key: "date", header: "Date", accessor: r => r.plan.date.slice(0, 10) }, { key: "machine", header: "Machine / line" }, { key: "shift", header: "Shift" }, { key: "product", header: "Product" },
      { key: "output", header: "Output", accessor: r => `${number(r.plan.totalCount)} ${r.plan.unit}` },
      { key: "oee", header: "OEE", accessor: r => <span className="font-semibold text-brand-600 dark:text-brand-300">{percent(r.oee)}</span> },
      { key: "status", header: "Report", accessor: r => <Status value={r.plan.status} /> },
      { key: "details", header: "Action", accessor: r => <ActionButton kind="view" label="Details" onClick={() => setSelectedId(String(r.plan.id))} /> },
    ]} />
    {selectedId && !selectedRow && !report.loading && !report.error && <Notice>The selected report is outside the current filters.</Notice>}
    <ProductionDetailsModal row={selectedRow} refresh={report.refresh} onClose={() => setSelectedId("")} />
    <ComponentCard title="OEE Calculation"><div className="grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-4">{[["Availability", "Run time / planned production time"], ["Performance", "Ideal production time / run time"], ["Quality", "Good output / total output"], ["OEE", "Availability × Performance × Quality"]].map(([name, formula]) => <div key={name}><p className="font-medium">{name}</p><p className="mt-1 text-gray-500 dark:text-gray-400">{formula}</p></div>)}</div></ComponentCard>
  </Page>;
}
