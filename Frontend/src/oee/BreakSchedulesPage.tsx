"use client";
import Link from "next/link";
import { ActionButton } from "./ActionIcon";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button, Field, Notice, Page, Records, permissions, request, useAction } from "./shared";

type BreakSchedule = { id: number; name: string; startTime: string; endTime: string };

export default function BreakSchedulesPage() {
  const action = useAction(); const allowed = permissions().manage;
  const [rows, setRows] = useState<BreakSchedule[]>([]); const [loading, setLoading] = useState(true); const [loadError, setLoadError] = useState(""); const [version, setVersion] = useState(0);
  const [open, setOpen] = useState(false); const [editing, setEditing] = useState<number | null>(null); const [name, setName] = useState(""); const [start, setStart] = useState(""); const [end, setEnd] = useState(""); const [error, setError] = useState("");
  function refresh() { setLoading(true); setVersion(v => v + 1); }
  useEffect(() => {
    const controller = new AbortController();
    request<BreakSchedule[]>("/break-schedules", "GET", undefined, controller.signal).then(data => { setRows(data); setLoadError(""); }).catch(e => { if (!controller.signal.aborted) setLoadError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [version]);
  function edit(row?: BreakSchedule) { setEditing(row?.id ?? null); setName(row?.name ?? ""); setStart(row?.startTime ?? ""); setEnd(row?.endTime ?? ""); setError(""); setOpen(true); }
  function close() { if (!action.busy) setOpen(false); }
  async function save() {
    setError(""); await action.run(async () => { try {
      await request(editing === null ? "/break-schedules" : `/break-schedules/${editing}`, editing === null ? "POST" : "PUT", { name: name.trim(), startTime: start, endTime: end });
      setOpen(false); refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save break schedule."); throw e; } });
  }
  return <Page title="Default interruptions">
    {action.notice}{loadError && <Notice error>{loadError}</Notice>}
    <Records title="Default interruptions" rows={rows} loading={loading}
      actions={<>{allowed && <Button size="sm" className="h-10" disabled={action.busy} onClick={() => edit()}>+ Add interruption</Button>}<Link href="/configuration/presets" className="inline-flex h-11 min-h-11 items-center gap-2 rounded-lg border border-brand-400 px-4 text-sm font-medium text-brand-700 transition hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:border-brand-500 dark:text-brand-300 dark:hover:bg-brand-500/10">Shift presets <span aria-hidden="true">&rarr;</span></Link></>}
      columns={[{ key: "name", header: "Name" }, { key: "startTime", header: "Start time", align: "center" }, { key: "endTime", header: "End time", align: "center" }, ...(allowed ? [{ key: "edit", header: "Actions", accessor: (row: BreakSchedule) => <ActionButton kind="edit" label="Edit interruption" onClick={() => edit(row)} /> }] : [])]} />
    <Modal isOpen={open && allowed} onClose={close} className="mx-4 max-w-lg p-6 sm:p-8">
      <div role="dialog" aria-modal="true" aria-labelledby="break-schedule-title" className="space-y-5"><h2 id="break-schedule-title" className="text-lg font-semibold">{editing === null ? "Add default interruption" : "Edit default interruption"}</h2>{error && <Notice error>{error}</Notice>}
        <Field label="Name" value={name} onChange={setName} disabled={action.busy} />
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Start time" type="time" step={60} value={start} onChange={setStart} disabled={action.busy} /><Field label="End time" type="time" step={60} value={end} onChange={setEnd} disabled={action.busy} /></div>
        <p className="text-sm text-gray-500">An interruption ending after midnight can have an end time earlier than its start time.</p>
        <div className="flex justify-end gap-3"><Button size="sm" disabled={action.busy || !name.trim() || name.trim().length > 100 || !start || !end || start === end} onClick={() => void save()}>Save</Button></div>
      </div>
    </Modal>
  </Page>;
}
