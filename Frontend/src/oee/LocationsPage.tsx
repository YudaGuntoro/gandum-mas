"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmAction } from "@/components/common/ConfirmationHost";
import { Modal } from "@/components/ui/modal";
import { ActionButton } from "./ActionIcon";
import { Button, Field, Notice, Page, Records, permissions, request, useAction, useReport, type Master } from "./shared";

export default function LocationsPage() {
  const router = useRouter();
  const report = useReport();
  const action = useAction();
  const allowed = permissions().manage;
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Master | null>(null);
  const [name, setName] = useState("");
  const [formError, setFormError] = useState("");

  function openForm(location?: Master) {
    setEditing(location ?? null);
    setName(location?.name ?? "");
    setFormError("");
    setFormOpen(true);
  }
  async function save() {
    setFormError("");
    await action.run(async () => {
      try {
        await request(editing ? `/locations/${editing.id}` : "/locations", editing ? "PUT" : "POST", { name: name.trim() });
        setFormOpen(false);
        report.refresh();
      } catch (error) {
        setFormError(error instanceof Error ? error.message : "Unable to save location.");
        throw error;
      }
    }, editing ? "Location updated." : "Location added.");
  }
  async function remove(location: Master) {
    if (!await confirmAction(`Delete location ${location.name}? Locations assigned to machines cannot be deleted.`)) return;
    await action.run(async () => { await request(`/locations/${location.id}`, "DELETE"); report.refresh(); }, "Location deleted.");
  }

  return <Page title="Locations">
    {report.error && <Notice error>{report.error}</Notice>}
    <Records title="Locations" rows={report.masters.locations} loading={report.loading} onRowClick={location => router.push(`/configuration?locationId=${location.id}`)}
      actions={allowed ? <Button size="sm" className="h-10" disabled={action.busy} onClick={() => openForm()}>+ Add location</Button> : undefined}
      columns={[
        { key: "name", header: "Location" },
        { key: "machines", header: "Machines", align: "center", accessor: (location: Master) => report.masters.machines.filter(machine => machine.locationId === location.id).length },
        ...(allowed ? [{ key: "action", header: "Actions", align: "center" as const, accessor: (location: Master) => <div className="flex justify-center gap-1"><ActionButton kind="edit" label="Update location" disabled={action.busy} onClick={() => openForm(location)} /><ActionButton kind="delete" label="Delete location" disabled={action.busy} onClick={() => void remove(location)} /></div> }] : []),
      ]} />
    <Modal isOpen={formOpen} onClose={() => { if (!action.busy) setFormOpen(false); }} className="mx-4 max-w-lg p-6">
      <div role="dialog" aria-modal="true" aria-labelledby="location-form-title" className="space-y-5">
        <h2 id="location-form-title" className="text-lg font-semibold">{editing ? "Update location" : "Add location"}</h2>
        <p className="text-sm text-gray-500">{editing ? "Update the location name used for its machines." : "Add a building or location where machines are installed."}</p>
        {formError && <Notice error>{formError}</Notice>}
        <Field label="Location name" value={name} onChange={setName} disabled={action.busy} />
        <div className="flex justify-end gap-3"><Button size="sm" disabled={action.busy || !name.trim() || name.trim().length > 150} onClick={() => void save()}>{action.busy ? "Saving..." : editing ? "Save changes" : "Add location"}</Button></div>
      </div>
    </Modal>
  </Page>;
}
