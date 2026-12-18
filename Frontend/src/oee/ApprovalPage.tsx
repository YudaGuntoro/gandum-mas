"use client";
import { confirmAction } from "@/components/common/ConfirmationHost";
import { useState } from "react";
import Image from "next/image";
import { ActionButton } from "./ActionIcon";
import { Modal } from "@/components/ui/modal";
import { Calculation, ProductionDetailsModal, ShiftContext } from "./ProductionDetails";
import { Button, Page, Field, Notice, Records, Status, ReportFilters, request, responseError, useAction, useReport, permissions, percent, type Row , machineLocation, machineName } from "./shared";
import { getApiBaseUrl } from "@/lib/api";
import { clearAuthSession, redirectToSignIn } from "@/lib/auth";

export default function ApprovalPage({ initialPlan = "", initialDate = "", initialMachine = "", initialLocation = "" }: { initialPlan?: string; initialHistory?: boolean; initialDate?: string; initialMachine?: string; initialLocation?: string }) {
  const report = useReport({ from: initialDate, to: initialDate, machineId: initialMachine, locationId: initialLocation });
  const action = useAction();
  const [awaitingOnly, setAwaitingOnly] = useState(false);
  const [search, setSearch] = useState("");
  const exportAction = useAction();
  const [selected, setSelected] = useState<number | null>(initialPlan && /^\d+$/.test(initialPlan) ? Number(initialPlan) : null);
  const [detailsId, setDetailsId] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const pending = report.rows.filter(r => r.plan.status === "PENDING");
  const history = report.rows.filter(r => ["PENDING", "APPROVED", "REJECTED"].includes(r.plan.status));
  const row = history.find(r => r.plan.id === selected);
  const manage = permissions().manage;
  async function decide(kind: string) {
    if (!row) return;
    await request(`/plans/${row.plan.id}/decision`, "POST", { action: kind, note });
    window.dispatchEvent(new Event("approval-count-changed"));
    setSelected(null); setNote(""); report.refresh();
  }
  async function remove(item: Row) {
    if (!await confirmAction(`Delete the entire production plan for ${item.machine} on ${item.plan.date.slice(0, 10)}? Production results, downtime, maintenance records and approval data will also be deleted. This cannot be undone.`)) return;
    await action.run(async () => { await request(`/plans/${item.plan.id}/result-and-plan`, "DELETE"); window.dispatchEvent(new Event("approval-count-changed")); report.refresh(); }, "Production plan and its related data deleted.");
  }
  async function exportReport() {
    const query = new URLSearchParams(report.query);
    if (awaitingOnly) query.set("status", "PENDING");
    if (search) query.set("search", search);
    const response = await fetch(`${getApiBaseUrl()}/api/oee/export/approval?${query}`, { credentials: "include", headers: { "X-Requested-With": "XMLHttpRequest" } });
    if (response.status === 401) { clearAuthSession(); redirectToSignIn(); throw new Error("Your session has expired."); }
    if (!response.ok) throw new Error(await responseError(response));
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url; link.download = "approval-report.xlsx"; document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <Page title="Approvals">
    <ReportFilters report={report} compact actions={<Button size="sm" variant="outline" className="h-11 !bg-white !text-brand-700 !ring-brand-300 hover:!bg-brand-50 dark:!bg-gray-900 dark:!text-brand-300 dark:!ring-brand-700 dark:hover:!bg-gray-800" disabled={report.loading || !!report.error || exportAction.busy} onClick={() => void exportAction.run(exportReport, "Excel file created successfully.")}><Image src="/images/file-actions/export-xlsx.png" alt="" width={24} height={24} className="h-6 w-6 object-contain" />{exportAction.busy ? "Exporting..." : "Export"}</Button>} />
    {action.notice}{exportAction.notice}
    {!manage && <Notice>Only supervisors and administrators can approve reports.</Notice>}
    <Records onSearchChange={setSearch} title="Approval History" rows={awaitingOnly ? pending : history} loading={report.loading} minWidth="1050px" toolbarRight={<button type="button" aria-pressed={awaitingOnly} onClick={() => setAwaitingOnly(value => !value)} className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition ${awaitingOnly ? "border-orange-400 bg-orange-100 text-orange-800 dark:border-orange-600 dark:bg-orange-900/40 dark:text-orange-200" : "border-orange-200 bg-orange-50 text-orange-800 hover:border-orange-400 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-300"}`}><span className="h-2 w-2 rounded-full bg-orange-500" aria-hidden="true" />Awaiting approval <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-semibold tabular-nums text-orange-800 dark:bg-orange-900 dark:text-orange-100">{report.loading ? "..." : pending.length}</span>{awaitingOnly && <span aria-hidden="true">&#215;</span>}</button>} columns={[
      { key: "date", header: "Date / Shift", accessor: r => <div className="min-w-32"><p className="font-medium tabular-nums">{r.plan.date.slice(0, 10)}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{r.shift}</p></div> },
      { key: "location", header: "Location", accessor: r => machineLocation(report.masters, r.plan.machineId) },
      { key: "machine", header: "Machine / Product", accessor: r => <div className="min-w-44"><p className="font-medium">{machineName(report.masters, r.plan.machineId, r.machine)}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{r.product}</p></div> },
      { key: "status", header: "Status", accessor: r => <span className="whitespace-nowrap"><Status value={r.plan.status} /></span> },
      { key: "oee", header: "OEE", accessor: r => <span className="font-semibold tabular-nums">{percent(r.oee)}</span> },
      { key: "reviewed", header: "Reviewed", accessor: r => r.plan.reviewedBy ? <div className="min-w-36"><p className="font-medium">{r.plan.reviewedBy}</p><p className="mt-1 whitespace-nowrap text-xs text-gray-500 dark:text-gray-400">{r.plan.reviewedAt ? new Date(r.plan.reviewedAt.endsWith("Z") ? r.plan.reviewedAt : `${r.plan.reviewedAt}Z`).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"}</p></div> : <span className="text-gray-400">—</span> },
      { key: "review", header: "Actions", align: "center", accessor: r => <div className="flex items-center justify-center gap-1"><ActionButton kind="view" label="View report details" onClick={() => setDetailsId(r.plan.id)} /><ActionButton kind="edit" label="Update approval" disabled={!manage || action.busy} onClick={() => { setSelected(r.plan.id); setNote(r.plan.reviewNote ?? ""); }} /><ActionButton kind="delete" label="Delete production plan and related data" disabled={!manage || action.busy} onClick={() => void remove(r)} /></div> },
    ]} />
    <ProductionDetailsModal row={history.find(r => r.plan.id === detailsId)} refresh={report.refresh} onClose={() => setDetailsId(null)} />
    <Modal isOpen={!!row && manage} onClose={() => { if (!action.busy) setSelected(null); }} showCloseButton={false} className="mx-4 max-h-[90dvh] max-w-5xl overflow-y-auto p-5 sm:p-7">
      {row && <div role="dialog" aria-modal="true" aria-labelledby="review-title" className="space-y-5">
        <div className="flex items-center justify-between"><h2 id="review-title" className="text-lg font-semibold">Review Report</h2><Button size="sm" variant="outline" disabled={action.busy} onClick={() => setSelected(null)}>Close</Button></div>
        {action.notice}<ShiftContext row={row} /><Calculation row={row} refresh={report.refresh} />
        {row.plan.status !== "PENDING" && <Notice>Updating this decision replaces the previous review and records your name and the current time.</Notice>}<Field label="Review notes (required when returning a report)" value={note} onChange={setNote} disabled={action.busy} />
        <div className="flex flex-wrap gap-3"><Button size="sm" disabled={action.busy} onClick={() => void action.run(() => decide("approve"), "Report approved.")}>Approve</Button><Button size="sm" variant="outline" disabled={action.busy || !note.trim()} onClick={() => void action.run(() => decide("reject"), "Report returned for correction.")}>Return for Correction</Button></div>
      </div>}
    </Modal>
  </Page>;
}
