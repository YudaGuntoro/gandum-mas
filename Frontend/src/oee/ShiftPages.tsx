"use client";
import { ActionButton } from "./ActionIcon";

import { useEffect, useState } from "react";
import { ProductionDetailsModal, ShiftContext } from "./ProductionDetails";
import { Modal } from "@/components/ui/modal";
import { ComponentCard, Button, Page, DateField, Field, SelectField, options, Notice, Records, Status, request, useAction, useReport, permissions, number, percent, type Row } from "./shared";

export default function ShiftPage({ initialPlan = "", initialDate = "", initialMachine = "", initialStatus = "" }: { mode: "quality"; initialPlan?: string; initialDate?: string; initialMachine?: string; initialStatus?: string }) {
  const report = useReport({ from: initialDate, to: initialDate, machineId: initialMachine, status: initialStatus });
  const [id, setId] = useState(initialPlan);
  const rows = report.rows.filter(r => !!r.plan.productionCompletedAt && !r.plan.schedule?.offProduction);
  const row = rows.find(r => String(r.plan.id) === id);
  return <Page title="Production Results">
    {report.error && <Notice error>{report.error}</Notice>}
    <div className="grid gap-4 rounded-xl border border-gray-200 bg-white p-5 sm:grid-cols-2 xl:grid-cols-4 dark:border-gray-800 dark:bg-gray-900"><DateField label="Date" value={report.filters.from} onChange={v => { report.update("from", v); report.update("to", v); }} /><SelectField label="Machine / line" value={report.filters.machineId} onChange={v => report.update("machineId", v)} options={options(report.masters.machines)} placeholder="All machines" /><SelectField label="Shift" value={report.filters.shiftId} onChange={v => report.update("shiftId", v)} options={options(report.masters.shifts)} placeholder="All shifts" /><SelectField label="Report status" value={report.filters.status} onChange={v => report.update("status", v)} placeholder="All statuses" options={[{value:"DRAFT",label:"Draft"},{value:"PENDING",label:"Awaiting approval"},{value:"APPROVED",label:"Approved"},{value:"REJECTED",label:"Needs correction"}]} /></div>
    <Records title="Finished Production" rows={rows} loading={report.loading} initialLimit={10} columns={[{ key: "date", header: "Date", accessor: r => r.plan.date.slice(0, 10) }, { key: "machine", header: "Machine / line" }, { key: "shift", header: "Shift" }, { key: "product", header: "Product" }, { key: "lot", header: "Lot Number", accessor: r => r.plan.schedule?.lotNumber || "—" }, { key: "status", header: "Status", accessor: r => <Status value={r.plan.status} /> }, { key: "action", header: "Actions", accessor: r => <ActionButton kind={["DRAFT", "REJECTED"].includes(r.plan.status) ? "edit" : "view"} label={["DRAFT", "REJECTED"].includes(r.plan.status) ? "Enter Results" : "View Results"} onClick={() => setId(String(r.plan.id))} /> }]} />
    {!report.loading && !report.error && !rows.length && <Notice>No finished production matches these filters. Finish production in Operator Workstation first.</Notice>}
    <Modal isOpen={!!row} onClose={() => setId("")} showCloseButton={false} className="mx-4 max-h-[90vh] max-w-7xl overflow-y-auto p-5 sm:p-7"><div role="dialog" aria-modal="true" aria-labelledby="shift-details-title" className="space-y-5"><div className="flex items-center justify-between gap-4"><h2 id="shift-details-title" className="text-lg font-semibold">Production Results</h2><button type="button" onClick={() => setId("")} aria-label="Close quality details" className="rounded-lg px-3 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800">×</button></div>{row && <><ShiftContext row={row} /><Quality key={id} row={row} refresh={report.refresh} /></>}</div></Modal>
  </Page>;
}

function Quality({ row, refresh }: { row: Row; refresh: () => void }) {
  const [showDetails, setShowDetails] = useState(false);
  const action = useAction(); const access = permissions(); const locked = !["DRAFT", "REJECTED"].includes(row.plan.status) || !!row.plan.schedule?.offProduction || !access.operate;
  const [ok, setOk] = useState(String(row.plan.goodCount)); const [notes, setNotes] = useState(row.plan.defectReason);
  const [rejects, setRejects] = useState<{ category: string; quantity: string }[]>([]); const [loaded, setLoaded] = useState(false); const [error, setError] = useState("");
  useEffect(() => { let active = true; request<{ category: string; quantity: number }[]>(`/workflow/quality/${row.plan.id}`).then(items => { if (active) { setRejects(items.length ? items.map(r => ({ category: r.category, quantity: String(r.quantity) })) : row.plan.totalCount > row.plan.goodCount ? [{ category: "Previous rejects", quantity: String(row.plan.totalCount - row.plan.goodCount) }] : []); setLoaded(true); } }).catch(e => { if (active) setError(e.message); }); return () => { active = false; }; }, [row.plan.id, row.plan.totalCount, row.plan.goodCount]);
  const rejected = rejects.reduce((sum, r) => sum + Number(r.quantity), 0); const good = Number(ok); const total = good + rejected;
  const valid = loaded && ok !== "" && Number.isFinite(good) && good >= 0 && rejects.every(r => r.category.trim() && Number.isFinite(Number(r.quantity)) && Number(r.quantity) > 0);
  const update = (index: number, key: "category" | "quantity", value: string) => setRejects(list => list.map((r, i) => i === index ? { ...r, [key]: value } : r));
  async function save(submit: boolean) { await request(`/workflow/quality/${row.plan.id}`, "PUT", { totalCount: Number(total), rejects: rejects.map(r => ({ category: r.category, quantity: Number(r.quantity) })), notes }); if (submit) { await request(`/plans/${row.plan.id}/decision`, "POST", { action: "submit" }); window.dispatchEvent(new Event("approval-count-changed")); } refresh(); }
  return <>{action.notice}{error && <Notice error>{error}</Notice>}<div className="grid items-start gap-6 xl:grid-cols-[2fr_1fr]">
    <ComponentCard title="Production quantities"><Field label={`Good output / OK (${row.plan.unit})`} type="number" value={ok} onChange={setOk} disabled={locked} step={row.plan.unit === "unit" ? 1 : 0.0001} />
      <div className="space-y-4">{rejects.map((r, i) => <div key={i} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"><SelectField label={`NG type ${i + 1}`} value={r.category} onChange={v => update(i, "category", v)} disabled={locked} options={Array.from(new Set(["BM", "BC", "Other", r.category].filter(Boolean))).map(x => ({ value: x, label: x }))} /><Field label={`Rejects / NG (${row.plan.unit})`} type="number" value={r.quantity} onChange={v => update(i, "quantity", v)} disabled={locked} step={row.plan.unit === "unit" ? 1 : 0.0001} />{!locked && <Button size="sm" variant="outline" onClick={() => setRejects(list => list.filter((_, n) => i !== n))}>Remove</Button>}</div>)}</div>
      {!locked && <Button size="sm" variant="outline" disabled={rejects.length >= 30} onClick={() => setRejects(list => [...list, { category: "BM", quantity: "0" }])}>Add NG type</Button>}
      <Field label="Notes" value={notes} onChange={setNotes} disabled={locked} />
      <div className="flex flex-wrap gap-3"><Button size="sm" variant="outline" disabled={locked || !valid || action.busy} onClick={() => void action.run(() => save(false))}>Save draft</Button><Button size="sm" disabled={locked || !valid || action.busy} onClick={() => void action.run(() => save(true), "Report submitted for approval.")}>Submit for Approval</Button></div>
    </ComponentCard>
    <ComponentCard title="Quality summary"><p className="text-sm text-gray-500">Total production ({row.plan.unit})</p><p className="text-3xl font-semibold">{number(total)}</p><div className="grid grid-cols-2 gap-4"><div><p className="text-sm text-gray-500">NG</p><p className="mt-1 text-xl font-semibold">{number(rejected)}</p></div><div><p className="text-sm text-gray-500">Quality</p><p className="mt-1 text-xl font-semibold">{percent(total > 0 && good >= 0 ? good / total : null)}</p></div></div><Notice>All downtime must be verified before submission.</Notice>{locked && <Notice>This report is read-only.</Notice>}<Button size="sm" variant="outline" onClick={() => setShowDetails(true)}>View Report Details</Button></ComponentCard>
  </div><ProductionDetailsModal row={showDetails ? row : undefined} refresh={refresh} onClose={() => setShowDetails(false)} /></>;
}

