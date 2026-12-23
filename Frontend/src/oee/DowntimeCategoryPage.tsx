"use client";
import { confirmAction } from "@/components/common/ConfirmationHost";
import { ActionButton } from "./ActionIcon";
import { causeGroups } from "./causeGroups";

import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button, ComponentCard, Field, Notice, Page, Records, permissions, request, useAction, useReport, type Master } from "./shared";

type Category = "PLANNED" | "UNPLANNED";

export default function DowntimeCategoryPage() {
  const report = useReport();
  const action = useAction();
  const allowed = permissions().manage;
  const [editing, setEditing] = useState<Master | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [name, setName] = useState("");
  const [counts, setCounts] = useState(true);
  const [error, setError] = useState("");
  const unclassified = report.masters.downtimeTypes.filter(type => !type.category);

  function open(target: Category) { setEditing(null); setName(""); setCounts(true); setError(""); setCategory(target); }
  function close() { if (!action.busy) setCategory(null); }
  async function save() {
    if (!category) return;
    setError("");
    await action.run(async () => {
      try {
        await request(editing ? `/downtime-types/${editing.id}` : "/downtime-types", editing ? "PUT" : "POST", { name: name.trim(), countsForOee: counts, category });
        setCategory(null); setName(""); report.refresh();
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save downtime type."); throw reason; }
    });
  }
  async function remove(type: Master) { if (!await confirmAction(`Delete ${type.name}?`)) return; await action.run(async () => { await request(`/downtime-types/${type.id}`, "DELETE"); report.refresh(); }, "Deleted."); }
  async function assignGroup(id: number, group: string) {
    await action.run(async () => { await request(`/downtime-types/${id}/cause-group`, "PUT", { causeGroup: group || null }); report.refresh(); }, "Cause group updated.");
  }
  async function assign(id: number, target: Category) {
    await action.run(async () => { await request(`/downtime-types/${id}/category`, "PUT", { category: target }); report.refresh(); }, "Downtime type assigned.");
  }
  const columns = (target: Category) => [
    { key: "name", header: "Downtime type" },
    ...(target === "UNPLANNED" ? [{ key: "causeGroup", header: "Machine event group", accessor: (type: Master) => allowed ? <select aria-label={`Cause group for ${type.name}`} value={type.causeGroup ?? ""} disabled={action.busy} onChange={e => void assignGroup(type.id, e.target.value)} className="h-10 max-w-52 rounded-lg border border-gray-300 bg-white px-2 text-sm dark:border-gray-700 dark:bg-gray-900"><option value="">Not assigned</option>{causeGroups.map(group => <option key={group.value} value={group.value}>{group.label}</option>)}</select> : causeGroups.find(group => group.value === type.causeGroup)?.label ?? "Not assigned" }] : []),
    { key: "countsForOee", header: "Reduces OEE run time", align: "center" as const, accessor: (type: Master) => type.countsForOee ? "Yes, after verification" : "No" },
    ...(allowed ? [{ key: "move", header: "Actions", accessor: (type: Master) => <div className="flex justify-center"><ActionButton kind="edit" label="Edit downtime type" onClick={() => { setEditing(type); setName(type.name); setCounts(!!type.countsForOee); setError(""); setCategory(target); }} /><ActionButton kind="delete" label="Delete downtime type" onClick={() => void remove(type)} /><ActionButton kind="move" label={`Move to ${target === "PLANNED" ? "unplanned" : "planned"}`} disabled={action.busy} onClick={() => void assign(type.id, target === "PLANNED" ? "UNPLANNED" : "PLANNED")} /></div> }] : []),
  ];

  return <Page title="Downtime types">
    {report.error && <Notice error>{report.error}</Notice>}{action.notice}
    <ComponentCard title="Production time and losses">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-gray-200 p-4 dark:border-gray-700"><h3 className="font-semibold">Non-Scheduled Time</h3><p className="mt-2 text-sm text-gray-600 dark:text-gray-400">Holidays, no demand, or plant shutdown. Use OFF Production in Planning.</p></div>
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30"><h3 className="font-semibold">Planned Downtime</h3><p className="mt-2 text-sm text-gray-600 dark:text-gray-400">Maintenance, changeover, and cleaning scheduled before production. Scheduled stops and breaks reduce planned production time.</p></div>
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/30"><h3 className="font-semibold">Unplanned Downtime</h3><p className="mt-2 text-sm text-gray-600 dark:text-gray-400">Breakdown, process failure, or blocked material flow. Verified stops marked for OEE reduce run time and Availability.</p></div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30"><h3 className="font-semibold">Performance / Speed Loss</h3><p className="mt-2 text-sm text-gray-600 dark:text-gray-400">Minor stops and reduced speed may appear in Performance through actual output. The system does not classify minor stops automatically.</p></div>
      </div>
    </ComponentCard>
    <div className="grid min-w-0 items-start gap-6 xl:grid-cols-2">
      {(["PLANNED", "UNPLANNED"] as Category[]).map(target => <div key={target} className="min-w-0 space-y-4">
        {allowed && <Button size="sm" onClick={() => open(target)}>+ Add {target === "PLANNED" ? "planned" : "unplanned"} downtime</Button>}
        <Records title={target === "PLANNED" ? "Planned downtime (PDT)" : "Unplanned downtime"} rows={report.masters.downtimeTypes.filter(type => type.category === target)} columns={columns(target)} loading={report.loading} minWidth="480px" />
      </div>)}
    </div>
    {unclassified.length > 0 && <ComponentCard title="Unclassified downtime types">
      <div className="space-y-3">{unclassified.map(type => <div key={type.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700"><div><p className="font-medium">{type.name}</p><p className="text-sm text-gray-500">{type.countsForOee ? "Reduces OEE run time after verification" : "Does not reduce OEE run time"}</p></div>{allowed && <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={action.busy} onClick={() => void assign(type.id, "PLANNED")}>Assign to planned</Button><Button size="sm" variant="outline" disabled={action.busy} onClick={() => void assign(type.id, "UNPLANNED")}>Assign to unplanned</Button></div>}</div>)}</div>
    </ComponentCard>}
    <Modal isOpen={!!category} onClose={close} className="mx-4 max-w-lg p-6 sm:p-8">
      <div role="dialog" aria-modal="true" aria-labelledby="downtime-modal-title" className="space-y-6">
        <h2 id="downtime-modal-title" className="text-lg font-semibold">{editing ? "Edit" : "Add"} {category === "PLANNED" ? "planned" : "unplanned"} downtime type</h2>
        {error && <Notice error>{error}</Notice>}
        <Field label="Name" value={name} onChange={setName} disabled={action.busy} />
        <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={counts} disabled={action.busy} onChange={event => setCounts(event.target.checked)} />Reduces OEE run time after verification</label>
        <div className="flex justify-end gap-3"><Button size="sm" disabled={action.busy || !name.trim() || name.trim().length > 150} onClick={() => void save()}>Save</Button></div>
      </div>
    </Modal>
  </Page>;
}
