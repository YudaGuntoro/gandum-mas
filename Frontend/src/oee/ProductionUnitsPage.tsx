"use client";
import { useEffect, useState } from "react";
import { confirmAction } from "@/components/common/ConfirmationHost";
import { Modal } from "@/components/ui/modal";
import { ActionButton } from "./ActionIcon";
import { Button, Field, Notice, Page, Records, permissions, request, useAction } from "./shared";

type Unit = { id: number; code: string; name: string };
export default function ProductionUnitsPage() {
  const allowed = permissions().manage; const action = useAction();
  const [units, setUnits] = useState<Unit[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [version, setVersion] = useState(0);
  const [open, setOpen] = useState(false); const [editing, setEditing] = useState<Unit | null>(null); const [code, setCode] = useState(""); const [name, setName] = useState(""); const [formError, setFormError] = useState("");
  useEffect(() => { const abort = new AbortController(); request<Unit[]>("/production-units", "GET", undefined, abort.signal).then(items => { setUnits(items); setError(""); }).catch(e => { if (!abort.signal.aborted) setError(e.message); }).finally(() => { if (!abort.signal.aborted) setLoading(false); }); return () => abort.abort(); }, [version]);
  function edit(unit?: Unit) { setEditing(unit ?? null); setCode(unit?.code ?? ""); setName(unit?.name ?? ""); setFormError(""); setOpen(true); }
  async function save() { setFormError(""); await action.run(async () => { try { await request(editing ? `/production-units/${editing.id}` : "/production-units", editing ? "PUT" : "POST", { code: code.trim(), name: name.trim() }); setOpen(false); setVersion(v => v + 1); } catch (e) { setFormError(e instanceof Error ? e.message : "Unable to save unit."); throw e; } }, "Unit saved."); }
  async function remove(unit: Unit) { if (!await confirmAction(`Delete unit ${unit.name}?`)) return; await action.run(async () => { await request(`/production-units/${unit.id}`, "DELETE"); setVersion(v => v + 1); }, "Unit deleted."); }
  return <Page title="Production units">{action.notice}{error && <Notice error>{error}</Notice>}
    <Records title="Production units" rows={units} loading={loading} actions={allowed ? <Button size="sm" onClick={() => edit()}>+ Add unit</Button> : undefined} columns={[{ key: "code", header: "Code" }, { key: "name", header: "Name" }, ...(allowed ? [{ key: "actions", header: "Actions", align: "center" as const, accessor: (unit: Unit) => <div className="flex justify-center"><ActionButton kind="edit" label="Edit unit" onClick={() => edit(unit)} /><ActionButton kind="delete" label="Delete unit" disabled={action.busy} onClick={() => void remove(unit)} /></div> }] : [])]} />
    <Modal isOpen={open} onClose={() => { if (!action.busy) setOpen(false); }} className="mx-4 max-w-lg p-6"><div role="dialog" aria-modal="true" aria-labelledby="unit-title" className="space-y-5"><h2 id="unit-title" className="text-lg font-semibold">{editing ? "Edit unit" : "Add unit"}</h2>{formError && <Notice error>{formError}</Notice>}<Field label="Code (e.g. kg, pcs)" value={code} onChange={setCode} disabled={!!editing || action.busy} /><Field label="Name" value={name} onChange={setName} disabled={action.busy} /><p className="text-sm text-gray-500">The code is fixed after creation to preserve production history. The built-in unit uses whole numbers; other units allow decimal quantities.</p><div className="flex justify-end"><Button size="sm" disabled={action.busy || !name.trim() || name.trim().length > 100 || !/^[a-z0-9_-]{1,10}$/.test(code.trim()) || code.trim() === "mixed"} onClick={() => void save()}>Save</Button></div></div></Modal>
  </Page>;
}
