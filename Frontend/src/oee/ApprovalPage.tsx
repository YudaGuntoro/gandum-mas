"use client";
import { ActionButton } from "./ActionIcon";
import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Calculation, ShiftContext } from "./ProductionDetails";
import { Button, Page, Field, Notice, Records, PlanLink, Status, ReportFilters, request, useAction, useReport, permissions, percent } from "./shared";
import { getApiBaseUrl } from "@/lib/api";
import { clearAuthSession, redirectToSignIn } from "@/lib/auth";

export default function ApprovalPage({ initialDate = "", initialMachine = "" }: { initialHistory?: boolean; initialDate?: string; initialMachine?: string }) {
  const report = useReport({ from: initialDate, to: initialDate, machineId: initialMachine });
  const action = useAction();
  const [awaitingOnly, setAwaitingOnly] = useState(false);
  const exportAction = useAction();
  const [selected, setSelected] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const pending = report.rows.filter(r => r.plan.status === "PENDING");
  const history = report.rows.filter(r => ["PENDING", "APPROVED", "REJECTED"].includes(r.plan.status));
  const row = pending.find(r => r.plan.id === selected);
  const manage = permissions().manage;
  async function decide(kind: string) {
    if (!row) return;
    await request(`/plans/${row.plan.id}/decision`, "POST", { action: kind, note });
    window.dispatchEvent(new Event("approval-count-changed"));
    setSelected(null); setNote(""); report.refresh();
  }
  async function exportReport(status: string) {
    const query = new URLSearchParams(report.query);
    query.set("status", status);
    const response = await fetch(`${getApiBaseUrl()}/api/oee/export/approval?${query}`, { credentials: "include", headers: { "X-Requested-With": "XMLHttpRequest" } });
    if (response.status === 401) { clearAuthSession(); redirectToSignIn(); throw new Error("Your session has expired."); }
    if (!response.ok) throw new Error("Unable to export approval reports. Please try again.");
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url; link.download = `approval-${status.toLowerCase()}.xlsx`; document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <Page title="Approvals">
    <ReportFilters report={report} />
    {action.notice}{exportAction.notice}
    {!manage && <Notice>Only supervisors and administrators can approve reports.</Notice>}
    <Records title="Approval History" rows={awaitingOnly ? pending : history} loading={report.loading} minWidth="1050px" titleActions={<select aria-label="Export Excel by status" value="" disabled={report.loading || !!report.error || exportAction.busy} onChange={event => { const status = event.target.value; if (status) void exportAction.run(() => exportReport(status), "Excel file created successfully."); }} className="h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"><option value="" disabled>{exportAction.busy ? "Exporting…" : "Export Excel"}</option><option value="APPROVED">Approved reports</option><option value="REJECTED">Returned reports</option><option value="PENDING">Awaiting approval</option></select>} toolbarRight={<button type="button" aria-pressed={awaitingOnly} onClick={() => setAwaitingOnly(value => !value)} className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors ${awaitingOnly ? "border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-600 dark:bg-brand-500/10 dark:text-brand-300" : "border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"}`}>Awaiting Approval <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${awaitingOnly ? "bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200" : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"}`}>{report.loading ? "…" : pending.length}</span>{awaitingOnly && <span aria-hidden="true">×</span>}</button>} columns={[
      { key: "date", header: "Date / Shift", accessor: r => <div className="min-w-32"><p className="font-medium tabular-nums">{r.plan.date.slice(0, 10)}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{r.shift}</p></div> },
      { key: "machine", header: "Machine / Product", accessor: r => <div className="min-w-44"><p className="font-medium">{r.machine}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{r.product}</p></div> },
      { key: "status", header: "Status", accessor: r => <span className="whitespace-nowrap"><Status value={r.plan.status} /></span> },
      { key: "oee", header: "OEE", accessor: r => <span className="font-semibold tabular-nums">{percent(r.oee)}</span> },
      { key: "reviewed", header: "Reviewed", accessor: r => r.plan.reviewedBy ? <div className="min-w-36"><p className="font-medium">{r.plan.reviewedBy}</p><p className="mt-1 whitespace-nowrap text-xs text-gray-500 dark:text-gray-400">{r.plan.reviewedAt ? new Date(r.plan.reviewedAt.endsWith("Z") ? r.plan.reviewedAt : `${r.plan.reviewedAt}Z`).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"}</p></div> : <span className="text-gray-400">—</span> },
      { key: "review", header: "Action", align: "center", accessor: r => r.plan.status === "PENDING" && manage ? <ActionButton kind="view" label="Review report" onClick={() => { setSelected(r.plan.id); setNote(""); }} /> : <PlanLink row={r} /> },
    ]} />
    <Modal isOpen={!!row && manage} onClose={() => { if (!action.busy) setSelected(null); }} showCloseButton={false} className="mx-4 max-h-[90dvh] max-w-5xl overflow-y-auto p-5 sm:p-7">
      {row && <div role="dialog" aria-modal="true" aria-labelledby="review-title" className="space-y-5">
        <div className="flex items-center justify-between"><h2 id="review-title" className="text-lg font-semibold">Review Report</h2><Button size="sm" variant="outline" disabled={action.busy} onClick={() => setSelected(null)}>Close</Button></div>
        {action.notice}<ShiftContext row={row} /><Calculation row={row} refresh={report.refresh} />
        <Field label="Review notes (required when returning a report)" value={note} onChange={setNote} disabled={action.busy} />
        <div className="flex flex-wrap gap-3"><Button size="sm" disabled={action.busy} onClick={() => void action.run(() => decide("approve"), "Report approved.")}>Approve</Button><Button size="sm" variant="outline" disabled={action.busy || !note.trim()} onClick={() => void action.run(() => decide("reject"), "Report returned for correction.")}>Return for Correction</Button></div>
      </div>}
    </Modal>
  </Page>;
}
