"use client";
import { useEffect, useState } from "react";
import { ComponentCard, Page, Notice, Records, PlanLink, baseColumns, ExportButton, ReportFilters, useReport, request, number, percent, type Downtime, type Row } from "./shared";
import type { DataTableColumn } from "@/components/common/DataTable";
import ReportCharts from "./ReportCharts";

export default function ReportsPage({ kind }: { kind: "downtime" | "quality" }) {
  const report = useReport({ status: kind === "quality" ? "APPROVED" : "" });
  const [events, setEvents] = useState<{ query: string; rows: Downtime[]; error: string } | null>(null);
  useEffect(() => {
    if (kind !== "downtime") return;
    const abort = new AbortController();
    request<Downtime[]>(`/workflow/downtimes?${report.query}`, "GET", undefined, abort.signal)
      .then(rows => setEvents({ query: report.query, rows, error: "" }))
      .catch(error => { if (!abort.signal.aborted) setEvents({ query: report.query, rows: [], error: error.message }); });
    return () => abort.abort();
  }, [report.query, kind]);
  const current = events?.query === report.query ? events : null;
  const downs = current?.rows ?? [];
  const columns: DataTableColumn<Row>[] = [...baseColumns(report.masters),
    { key: "unit", header: "Unit", accessor: r => r.plan.unit },
    { key: "total", header: "Total", accessor: r => number(r.plan.totalCount) },
    { key: "good", header: "Good / OK", accessor: r => number(r.plan.goodCount) },
    { key: "reject", header: "Rejects / NG", accessor: r => number(r.plan.totalCount - r.plan.goodCount) },
    { key: "quality", header: "Quality", accessor: r => percent(r.quality) },
    { key: "details", header: "Action", accessor: r => <PlanLink row={r} /> },
  ];
  const losses = Object.entries(downs.filter(d => d.verified && report.masters.downtimeTypes.find(t => t.id === d.downtimeTypeId)?.countsForOee).reduce<Record<string, number>>((result, d) => {
    const name = report.masters.downtimeTypes.find(t => t.id === d.downtimeTypeId)?.name || "Other";
    result[name] = (result[name] || 0) + d.durationMinutes; return result;
  }, {})).sort((a, b) => b[1] - a[1]);
  const totalLoss = losses.reduce((sum, [, minutes]) => sum + minutes, 0);
  return <Page title={kind === "quality" ? "Quality Report" : "Downtime Report"}>
    <ReportFilters report={report} showStatus />
    <div className="flex justify-end"><ExportButton kind={kind} query={report.query} planningStyle disabled={report.loading || !!report.error || (kind === "downtime" && (!current || !!current.error))} /></div>
    {current?.error && <Notice error>{current.error}</Notice>}
    {!report.loading && (kind === "quality" || current) && <ReportCharts kind={kind} rows={report.rows} downs={downs} masters={report.masters} />}
    {kind === "downtime" && <ComponentCard title="Top OEE Losses" desc="Verified stops that reduce run time.">
      {!current ? <p className="text-sm text-gray-500">Loading…</p> : current.error ? <p className="text-sm text-gray-500">Loss data unavailable.</p> : losses.length ? <div className="space-y-4">{losses.map(([name, minutes], i) => <div key={name}><div className="mb-2 flex flex-wrap justify-between gap-2 text-sm"><span>{name}</span><span>{number(minutes)} min · {percent(losses.slice(0, i + 1).reduce((sum, [, v]) => sum + v, 0) / totalLoss)} cumulative</span></div><div className="h-2 rounded-full bg-gray-100 dark:bg-gray-800"><div className="h-2 rounded-full bg-brand-500" style={{ width: `${minutes / totalLoss * 100}%` }} /></div></div>)}</div> : <p className="text-sm text-gray-500">No verified losses.</p>}
    </ComponentCard>}
    {kind === "downtime" ? <Records title="Downtime Events" rows={downs} loading={report.loading || !current} columns={[
      { key: "date", header: "Date", accessor: d => d.date.slice(0, 10) }, { key: "machine", header: "Machine" }, { key: "shift", header: "Shift" },
      { key: "startAt", header: "Start", accessor: d => d.startAt.replace("T", " ").slice(0, 16) }, { key: "endAt", header: "End", accessor: d => d.endAt.replace("T", " ").slice(0, 16) },
      { key: "durationMinutes", header: "Minutes", accessor: d => number(d.durationMinutes) },
      { key: "type", header: "Type", accessor: d => report.masters.downtimeTypes.find(t => t.id === d.downtimeTypeId)?.name || "—" },
      { key: "reason", header: "Cause" }, { key: "verified", header: "Verification", accessor: d => d.verified ? "Verified" : "Awaiting verification" },
    ]} /> : <Records title="Quality Results" rows={report.rows} columns={columns} loading={report.loading} />}
  </Page>;
}
