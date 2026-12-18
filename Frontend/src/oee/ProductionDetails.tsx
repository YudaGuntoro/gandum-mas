"use client";

import { useId } from "react";
import { Modal } from "@/components/ui/modal";
import { ComponentCard, Notice, Status, number, percent, type Row } from "./shared";

export function ShiftContext({ row, showReviewNote = true }: { row: Row; showReviewNote?: boolean }) {
  return <ComponentCard title="Production Details"><div className="grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-5"><div><p className="text-gray-500">Lot Number</p><p className="mt-1 font-medium">{row.plan.schedule?.lotNumber || "Not entered"}</p></div><div><p className="text-gray-500">Date / shift</p><p className="mt-1 font-medium">{row.plan.date.slice(0, 10)} · {row.shift}</p></div><div><p className="text-gray-500">Machine / product</p><p className="mt-1 font-medium">{row.machine} · {row.product}</p></div><div><p className="text-gray-500">Planned time</p><p className="mt-1 font-medium">{number(row.plan.plannedMinutes)} minutes</p></div><div><p className="mb-1 text-gray-500">Status</p><Status value={row.plan.status} /></div></div>{showReviewNote && row.plan.reviewNote && <Notice>Reviewer notes: {row.plan.reviewNote}</Notice>}{row.plan.schedule?.offProduction && <Notice>OFF Production: {row.plan.schedule.reason}</Notice>}</ComponentCard>;
}

export function Calculation({ row }: { row: Row; refresh: () => void }) {
  const p = row.plan;
  const formulas = [
    { name: "Availability", formula: "Run time ÷ Planned Production Time", source: `${number(row.runMinutes)} minutes ÷ ${number(p.plannedMinutes)} minutes`, value: row.availability },
    { name: "Performance", formula: "(Ideal cycle time × total production ÷ 60) ÷ run time", source: `(${number(p.idealCycleSeconds)} seconds/${p.unit} × ${number(p.totalCount)} ${p.unit} ÷ 60) ÷ ${number(row.runMinutes)} minutes`, value: row.performance },
    { name: "Quality", formula: "Good output ÷ total production", source: `${number(p.goodCount)} ${p.unit} ÷ ${number(p.totalCount)} ${p.unit}`, value: row.quality },
    { name: "OEE", formula: "Availability × Performance × Quality", source: `${percent(row.availability)} × ${percent(row.performance)} × ${percent(row.quality)}`, value: row.oee },
  ];
  return <><div className="grid gap-6 md:grid-cols-2">{formulas.map(f => <ComponentCard title={f.name} key={f.name} desc={f.formula}><p className="text-3xl font-semibold text-brand-600 dark:text-brand-300">{percent(f.value)}</p><p className="text-sm text-gray-500">{f.source}</p>{f.value == null && <Notice>No result yet.</Notice>}</ComponentCard>)}</div>
    <ComponentCard title="Calculation data"><dl className="grid gap-4 text-sm sm:grid-cols-3">{[["Verified downtime", `${number(row.downtimeMinutes)} minutes`], ["Defective output", `${number(p.totalCount - p.goodCount)} ${p.unit}`], ["Ideal cycle time when the plan was created", `${number(p.idealCycleSeconds)} seconds/${p.unit}`]].map(([k, v]) => <div key={k}><dt className="text-gray-500">{k}</dt><dd className="mt-1 font-medium">{v}</dd></div>)}</dl><p className="text-sm text-gray-500">Run time = planned production time − verified downtime counted towards OEE.</p></ComponentCard>
  </>;
}

export function ProductionDetailsModal({ row, refresh, onClose, showReviewNote = true }: { row?: Row; refresh: () => void; onClose: () => void; showReviewNote?: boolean }) {
  const titleId = useId();
  return <Modal isOpen={!!row} onClose={onClose} showCloseButton={false} className="mx-4 max-h-[90vh] max-w-6xl overflow-y-auto p-5 sm:p-7">
    <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="space-y-5 text-gray-800 dark:text-white/90">
      <div className="flex items-center justify-between gap-4"><h2 id={titleId} className="text-lg font-semibold">Production Report Details</h2><button type="button" onClick={onClose} aria-label="Close production report details" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gray-100 text-2xl leading-none text-gray-600 transition hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700">&times;</button></div>
      {row && <><ShiftContext row={row} showReviewNote={showReviewNote} /><Calculation key={row.plan.id} row={row} refresh={refresh} /></>}
    </div>
  </Modal>;
}
