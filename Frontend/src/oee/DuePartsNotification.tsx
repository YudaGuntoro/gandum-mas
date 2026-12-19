"use client";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { getApiBaseUrl } from "@/lib/api";
import RepairGuides from "./RepairGuides";
import PartGuideSelector from "./PartGuideSelector";
import { Button, ComponentCard, DateField, Notice, localDate, permissions, request, responseError, useAction } from "./shared";

type Part = { id: number; name: string; installedDate: string; lastReplacedDate: string | null; replacementDate: string };
type Entry = { id: number; workDate: string; workType: string; details: string; recordedBy: string; hasPhoto: boolean };
export default function DuePartsNotification({ machineId, machineName }: { machineId: number; machineName: string }) {
  const [parts, setParts] = useState<Part[]>([]); const [selected, setSelected] = useState<Part | null>(null); const [guides, setGuides] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false); const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<Entry[]>([]); const [error, setError] = useState(""); const [version, setVersion] = useState(0);
  const [date, setDate] = useState(localDate); const [notes, setNotes] = useState(""); const [photo, setPhoto] = useState<File | null>(null); const [completed, setCompleted] = useState(false); const action = useAction();
  useEffect(() => {
    const abort = new AbortController(); let pending = false;
    async function check() {
      if (pending) return; pending = true;
      try { const all = await request<Part[]>(`/machine-parts/${machineId}`, "GET", undefined, abort.signal); if (!abort.signal.aborted) { setParts(all.filter(part => part.replacementDate <= localDate())); setError(""); } }
      catch (e) { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "Unable to check replacement dates."); }
      finally { pending = false; if (!abort.signal.aborted) setLoading(false); }
    }
    void check(); const timer = window.setInterval(check, 60000); window.addEventListener("focus", check);
    return () => { abort.abort(); window.clearInterval(timer); window.removeEventListener("focus", check); };
  }, [machineId, version]);
  useEffect(() => {
    if (!selected) return;
    const abort = new AbortController();
    request<Entry[]>(`/machine-parts/${machineId}/${selected.id}/history`, "GET", undefined, abort.signal).then(setHistory).catch(e => { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "Unable to load history."); });
    return () => abort.abort();
  }, [machineId, selected, version]);
  async function save() {
    if (!selected) return;
    await action.run(async () => {
      const form = new FormData(); form.append("workDate", date); form.append("notes", notes.trim()); form.append("completed", String(completed)); if (photo) form.append("photo", photo);
      const result = await fetch(`${getApiBaseUrl()}/api/oee/part-work/${machineId}/${selected.id}`, { method: "POST", credentials: "include", headers: { "X-Requested-With": "XMLHttpRequest" }, body: form });
      if (!result.ok) throw new Error(await responseError(result));
      setNotes(""); setPhoto(null); setCompleted(false); setDate(localDate()); setSelected(null); setVersion(v => v + 1);
    }, "Replacement recorded.");
  }
  return <>
    <ComponentCard title="Continuous Improvement" desc="Part replacement reminders for this machine.">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-gray-500 dark:text-gray-400">Select a reminder to view the guide and record completed work.</p><Button size="sm" variant="outline" onClick={() => setBrowseOpen(true)}>Spare parts, guides &amp; history</Button></div>
        {error && <Notice error>{error}</Notice>}{action.notice}
        {loading ? <p className="text-sm text-gray-500">Loading reminders...</p> : error && parts.length === 0 ? null : parts.length === 0 ? <div className="rounded-xl border border-gray-200 px-4 py-5 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">No part replacements are due for this machine.</div> : <ul aria-label="Part replacement reminders" className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 dark:divide-gray-700 dark:border-gray-700">{[...parts].sort((a, b) => a.replacementDate.localeCompare(b.replacementDate) || a.name.localeCompare(b.name)).map(part => <li key={part.id}><button type="button" onClick={() => { setError(""); setHistory([]); setDate(localDate()); setNotes(""); setPhoto(null); setCompleted(false); setSelected(part); }} className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-4 text-left hover:bg-gray-50 dark:hover:bg-gray-800"><span className="min-w-0"><span className="block break-words text-sm font-semibold text-gray-800 dark:text-white">{part.name}</span><span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">Estimated replacement: {part.replacementDate}</span></span><span className="flex items-center gap-3"><span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">{part.replacementDate < localDate() ? "Overdue" : "Due today"}</span><span aria-hidden="true" className="text-brand-600">&rarr;</span></span></button></li>)}</ul>}
      </div>
    </ComponentCard>
    {browseOpen && <PartGuideSelector machineId={machineId} machineName={machineName} onClose={() => setBrowseOpen(false)} />}
    {selected && <Modal isOpen onClose={() => { if (!action.busy && !guides) setSelected(null); }} showCloseButton={false} className="mx-4 max-h-[90vh] max-w-2xl overflow-y-auto p-5 sm:p-7">
      <div role="dialog" aria-modal="true" aria-labelledby="part-work-title" className="space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 pb-5 dark:border-gray-800">
          <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-300">Continuous improvement</p><h2 id="part-work-title" className="mt-2 break-words text-xl font-semibold text-gray-900 dark:text-white">{selected.name}</h2><p className="mt-1.5 text-sm text-gray-500 dark:text-gray-400">Estimated replacement date: <span className="font-medium text-gray-700 dark:text-gray-200">{selected.replacementDate}</span></p></div>
          <button type="button" aria-label="Close" disabled={action.busy} onClick={() => setSelected(null)} className="flex size-10 shrink-0 items-center justify-center rounded-full text-xl text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-800">&times;</button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-orange-200 bg-orange-50/60 p-4 dark:border-orange-900/60 dark:bg-orange-950/20"><div><h3 className="text-sm font-semibold text-gray-900 dark:text-white">Replacement guide</h3><p className="mt-1 text-xs leading-5 text-gray-500 dark:text-gray-400">Review the instructions before starting the work.</p></div><Button size="sm" variant="outline" onClick={() => setGuides(true)}>View or download PDF</Button></div>
        {action.notice}
        <section aria-labelledby="record-replacement-title" className="space-y-4"><div><h3 id="record-replacement-title" className="text-base font-semibold text-gray-900 dark:text-white">Record completed replacement</h3><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Submit after the work is complete to update the replacement date.</p></div>
          {permissions().operate && <div className="space-y-4"><DateField label="Work date" value={date} onChange={setDate} minDate={selected.lastReplacedDate || selected.installedDate} maxDate={localDate()} disabled={action.busy} /><label className="block text-sm font-medium text-gray-700 dark:text-gray-200">Work notes<textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={1000} disabled={action.busy} placeholder="Describe the replacement work" className="mt-2 min-h-24 w-full rounded-lg border border-gray-300 bg-transparent p-3 text-sm dark:border-gray-700" /></label><div><label htmlFor="replacement-photo" className="block text-sm font-medium text-gray-700 dark:text-gray-200">Photo evidence <span className="text-red-500">*</span></label><input id="replacement-photo" type="file" accept="image/jpeg,image/png" disabled={action.busy} onChange={e => setPhoto(e.target.files?.[0] ?? null)} className="mt-2 block w-full rounded-lg border border-gray-300 p-2 text-sm text-gray-500 file:mr-3 file:rounded-md file:border-0 file:bg-orange-50 file:px-3 file:py-2 file:font-medium file:text-orange-700 disabled:opacity-50 dark:border-gray-700 dark:text-gray-400 dark:file:bg-orange-500/10 dark:file:text-orange-300" /><p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">JPEG or PNG, up to 5 MB.</p>{photo && photo.size > 5 * 1024 * 1024 && <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">Photo must be no larger than 5 MB.</p>}</div><label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm font-medium text-gray-700 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-200"><input type="checkbox" checked={completed} onChange={e => setCompleted(e.target.checked)} disabled={action.busy} className="mt-0.5 size-4 accent-orange-500" /><span>I confirm the replacement has been completed.</span></label></div>}
        </section>
        <section aria-labelledby="part-history-title" className="border-t border-gray-200 pt-5 dark:border-gray-800"><h3 id="part-history-title" className="text-sm font-semibold text-gray-900 dark:text-white">Work history</h3>{history.length === 0 ? <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">No work recorded for this part yet.</p> : <ul className="mt-3 space-y-2">{history.map(entry => <li key={entry.id} className="rounded-lg border border-gray-200 p-3 text-sm dark:border-gray-700"><p className="font-medium">{entry.workDate} ? {entry.workType === "REPLACEMENT" ? "Replacement" : "Repair"} ? {entry.recordedBy}</p><p className="mt-1 whitespace-pre-wrap break-words">{entry.details}</p>{entry.hasPhoto && <a className="mt-2 inline-block text-brand-600 underline" href={`${getApiBaseUrl()}/api/oee/part-work/${machineId}/${selected.id}/${entry.id}/photo`} target="_blank" rel="noopener noreferrer">View photo</a>}</li>)}</ul>}</section>
        {permissions().operate && <div className="flex justify-end border-t border-gray-200 pt-5 dark:border-gray-800"><Button size="sm" disabled={action.busy || !completed || !photo || photo.size > 5 * 1024 * 1024 || !notes.trim() || !date || date < (selected.lastReplacedDate || selected.installedDate) || date > localDate()} onClick={() => void save()}>{action.busy ? "Submitting..." : "Submit completed replacement"}</Button></div>}
      </div>
    </Modal>}
    {selected && guides && <RepairGuides machineId={machineId} partId={selected.id} partName={selected.name} onClose={() => setGuides(false)} />}
  </>;
}
