"use client";

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Modal } from "@/components/ui/modal";
import { confirmAction } from "@/components/common/ConfirmationHost";
import { getApiBaseUrl } from "@/lib/api";
import { Button, Notice, request, responseError, useAction } from "./shared";

type Guide = { id: string; name: string };
export default function RepairGuides({ machineId, partId, partName, manage = false, onClose }: { machineId: number; partId: number; partName: string; manage?: boolean; onClose: () => void }) {
  const [guides, setGuides] = useState<Guide[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [version, setVersion] = useState(0);
  const [file, setFile] = useState<File | null>(null); const [dragging, setDragging] = useState(false); const [fileError, setFileError] = useState("");
  const input = useRef<HTMLInputElement>(null); const action = useAction();
  useEffect(() => { const abort = new AbortController(); request<Guide[]>(`/part-repair-guides/${machineId}/${partId}`, "GET", undefined, abort.signal).then(items => { setGuides(items); setError(""); }).catch(reason => { if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load repair guides."); }).finally(() => { if (!abort.signal.aborted) setLoading(false); }); return () => abort.abort(); }, [machineId, partId, version]);
  function selectFile(selected: File | undefined) {
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith(".pdf") || selected.size > 1 * 1024 * 1024 || selected.size === 0) { setFile(null); setFileError("Choose a PDF file up to 1 MB."); return; }
    setFileError(""); setFile(selected);
  }
  function browse(event: ChangeEvent<HTMLInputElement>) { selectFile(event.target.files?.[0]); event.target.value = ""; }
  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault(); setDragging(false); if (action.busy) return;
    if (event.dataTransfer.files.length !== 1) { setFile(null); setFileError("Choose one PDF file."); return; }
    selectFile(event.dataTransfer.files[0]);
  }
  async function upload() {
    if (!file) return;
    await action.run(async () => {
      const form = new FormData(); form.append("file", file);
      const response = await fetch(`${getApiBaseUrl()}/api/oee/part-repair-guides/${machineId}/${partId}`, { method: "POST", credentials: "include", headers: { "X-Requested-With": "XMLHttpRequest" }, body: form });
      if (!response.ok) throw new Error(await responseError(response)); setFile(null); setVersion(value => value + 1);
    }, "Repair guide uploaded.");
  }
  async function remove(guide: Guide) {
    if (!await confirmAction(`Delete ${guide.name}?`)) return;
    await action.run(async () => { await request(`/part-repair-guides/${machineId}/${partId}/${guide.id}`, "DELETE"); setVersion(value => value + 1); }, "Repair guide deleted.");
  }
  async function download(guide: Guide) {
    await action.run(async () => {
      const response = await fetch(`${getApiBaseUrl()}/api/oee/part-repair-guides/${machineId}/${partId}/${guide.id}`, { credentials: "include" });
      if (!response.ok) throw new Error(await responseError(response));
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a"); link.href = url; link.download = guide.name; document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "");
  }
  return <Modal isOpen onClose={() => { if (!action.busy) onClose(); }} showCloseButton={false} className="mx-4 max-h-[90vh] max-w-lg overflow-y-auto p-6 sm:p-7">
    <div role="dialog" aria-modal="true" aria-labelledby="repair-guides-title" className="space-y-5">
      <div><h2 id="repair-guides-title" className="text-lg font-semibold text-gray-900 dark:text-white">Repair guides</h2><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{partName}</p></div>
      {manage && <><input ref={input} type="file" accept=".pdf,application/pdf" className="hidden" onChange={browse} />
        <div onDragOver={event => { event.preventDefault(); if (!action.busy) setDragging(true); }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }} onDrop={drop} className={`rounded-xl border-2 border-dashed px-5 py-6 text-center transition-colors ${dragging ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10" : "border-gray-300 bg-gray-50/50 dark:border-gray-700 dark:bg-gray-800/30"}`}>
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4m-4 4 4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg></span>
          <p className="mt-3 text-sm font-semibold text-gray-800 dark:text-gray-100">Drag and drop a PDF here</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">PDF only, up to 1 MB</p>
          <Button size="sm" variant="outline" className="mt-4" disabled={action.busy} onClick={() => input.current?.click()}>Browse files</Button>
        </div>
        {fileError && <Notice error>{fileError}</Notice>}
        {file && <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2.5 dark:border-gray-700"><p className="min-w-0 truncate text-sm text-gray-700 dark:text-gray-200" title={file.name}>{file.name}</p><button type="button" disabled={action.busy} onClick={() => setFile(null)} aria-label="Remove selected file" className="shrink-0 rounded p-1 text-gray-500 hover:text-gray-800 disabled:opacity-50 dark:text-gray-400">&#10005;</button></div>}
      </>}
      {error && <Notice error>{error}</Notice>}
      <div><h3 className="mb-3 text-sm font-semibold text-gray-800 dark:text-gray-200">Uploaded guides</h3>{loading ? <p className="text-sm text-gray-500">Loading guides...</p> : guides.length === 0 ? <div className="rounded-xl border border-dashed border-gray-300 px-4 py-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">No repair guides have been uploaded for this part.</div> : <ul className="space-y-3">{guides.map(guide => <li key={guide.id} className="rounded-xl border border-gray-200 p-4 dark:border-gray-700"><div className="flex items-start gap-3"><span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-xs font-bold text-orange-700 dark:bg-orange-500/10 dark:text-orange-300">PDF</span><div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold text-gray-800 dark:text-gray-100">{guide.name}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Replacement guide</p></div>{manage && <button type="button" disabled={action.busy} onClick={() => void remove(guide)} aria-label={`Delete ${guide.name}`} className="shrink-0 rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button>}</div><div className="mt-4 flex flex-wrap gap-2"><a href={`${getApiBaseUrl()}/api/oee/part-repair-guides/${machineId}/${partId}/${guide.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800">View PDF</a><Button size="sm" variant="outline" disabled={action.busy} onClick={() => void download(guide)}>Download</Button></div></li>)}</ul>}</div>
      <div className="flex justify-end gap-3 border-t border-gray-100 pt-4 dark:border-gray-800"><Button size="sm" variant="outline" disabled={action.busy} onClick={onClose}>Close</Button>{manage && <Button size="sm" disabled={action.busy || !file} onClick={() => void upload()}>{action.busy ? "Uploading..." : "Upload PDF"}</Button>}</div>
    </div>
  </Modal>;
}
