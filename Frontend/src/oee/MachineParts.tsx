"use client";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { confirmAction } from "@/components/common/ConfirmationHost";
import { ActionButton } from "./ActionIcon";
import PartHistory from "./PartHistory";
import RepairGuides from "./RepairGuides";
import { getApiBaseUrl } from "@/lib/api";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import { Button, DateField, Field, Notice, Records, SelectField, localDate, request, responseError, useAction } from "./shared";

type Part = { id: number; machineId: number; name: string; installedDate: string; lastReplacedDate: string | null; serviceLife: number; lifeUnit: "DAYS" | "MONTHS" | "YEARS"; replacementDate: string };
const unitLabels: Record<Part["lifeUnit"], string> = { DAYS: "days", MONTHS: "months", YEARS: "years" };
function monthBefore(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 2, Math.min(day, lastDay))).toISOString().slice(0, 10);
}
function statusFor(date: string, today: string) {
  if (date <= today) return { label: "Need Maintenance", color: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300" };
  const days = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000;
  if (days <= 7) return { label: "Need Attention", color: "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300" };
  if (today >= monthBefore(date)) return { label: "Warning", color: "bg-yellow-50 text-yellow-700 dark:bg-yellow-500/15 dark:text-yellow-300" };
  return { label: "Normal", color: "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300" };
}
export default function MachineParts({ machineId, machineName, locationName, manage }: { machineId: number; machineName: string; locationName?: string; manage: boolean }) {
  const [rows, setRows] = useState<Part[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [version, setVersion] = useState(0); const [today, setToday] = useState(localDate);
  const [guidePart, setGuidePart] = useState<Part | null>(null); const [historyPart, setHistoryPart] = useState<Part | null>(null); const [form, setForm] = useState(false); const [editing, setEditing] = useState<Part | null>(null); const [name, setName] = useState(""); const [installed, setInstalled] = useState(""); const [lastReplaced, setLastReplaced] = useState(""); const [life, setLife] = useState(""); const [unit, setUnit] = useState<Part["lifeUnit"]>("MONTHS");
  const [pdf, setPdf] = useState<File | null>(null); const [pdfError, setPdfError] = useState("");
  const action = useAction();
  useEffect(() => { const abort = new AbortController(); request<Part[]>(`/machine-parts/${machineId}`, "GET", undefined, abort.signal).then(data => { setRows(data); setError(""); }).catch(e => { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "Unable to load parts."); }).finally(() => { if (!abort.signal.aborted) setLoading(false); }); return () => abort.abort(); }, [machineId, version]);
  useEffect(() => { const update = () => setToday(localDate()); const timer = window.setInterval(update, 60000); window.addEventListener("focus", update); return () => { window.clearInterval(timer); window.removeEventListener("focus", update); }; }, []);
  function openForm(part?: Part) { setPdf(null); setPdfError(""); setEditing(part ?? null); setName(part?.name ?? ""); setInstalled(part?.installedDate ?? localDate()); setLastReplaced(part?.lastReplacedDate ?? ""); setLife(part ? String(part.serviceLife) : ""); setUnit(part?.lifeUnit ?? "MONTHS"); setForm(true); }
  async function save() { await action.run(async () => {
    const part = await request<Part>(`/machine-parts/${machineId}${editing ? `/${editing.id}` : ""}`, editing ? "PUT" : "POST", { name: name.trim(), installedDate: installed, lastReplacedDate: lastReplaced || null, serviceLife: Number(life), lifeUnit: unit });
    setEditing(part); setVersion(v => v + 1);
    if (pdf) {
      const data = new FormData(); data.append("file", pdf);
      try {
        const response = await fetch(`${getApiBaseUrl()}/api/oee/part-repair-guides/${machineId}/${part.id}`, { method: "POST", credentials: "include", headers: { "X-Requested-With": "XMLHttpRequest" }, body: data });
        if (!response.ok) throw new Error(await responseError(response));
      } catch (reason) { throw new Error(`Part saved, but PDF upload failed. Retry Save to upload it: ${reason instanceof Error ? reason.message : "Connection error."}`); }
    }
    setPdf(null); setForm(false);
  }, editing ? "Part updated." : "Part added."); }
  async function remove(part: Part) { if (!await confirmAction(`Delete ${part.name} and its repair history from ${machineName}?`)) return; await action.run(async () => { await request(`/machine-parts/${machineId}/${part.id}`, "DELETE"); setVersion(v => v + 1); }, "Part deleted."); }
  return <div className="min-w-0 space-y-5 text-gray-800 dark:text-white/90">
    <PageBreadcrumb pageTitle="Machine assets / parts" parentTitle="Machine master" parentHref="/configuration" />
    {error && <Notice error>{error}</Notice>}
    <section aria-label="Selected machine" className="rounded-xl border border-brand-200 border-l-4 border-l-brand-500 bg-brand-50/60 p-5 dark:border-brand-800 dark:border-l-brand-400 dark:bg-brand-500/10">
      <dl className="grid gap-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div><dt className="text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">Machine / line</dt><dd className="mt-1 break-words text-2xl font-bold text-gray-900 dark:text-white">{machineName}</dd></div>
        <div className="sm:border-l sm:border-brand-200 sm:pl-6 dark:sm:border-brand-800"><dt className="text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-300">Location</dt><dd className="mt-1 break-words text-lg font-semibold">{locationName || "Location not assigned"}</dd></div>
      </dl>
      <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">Parts, replacement schedules and repair guides for this machine.</p>
    </section>
    <Records title="Assets / parts" rows={rows} loading={loading} minWidth="850px" actions={manage ? <Button size="sm" className="h-10" disabled={action.busy} onClick={() => openForm()}>+ Add part</Button> : undefined} columns={[
          { key: "name", header: "Asset / part" }, { key: "installedDate", header: "Installed date", align: "center" }, { key: "lastReplacedDate", header: "Last replaced", align: "center", accessor: p => p.lastReplacedDate || "-" }, { key: "serviceLife", header: "Service life", align: "center", accessor: p => `${p.serviceLife} ${unitLabels[p.lifeUnit]}` }, { key: "replacementDate", header: "Next replacement (estimated)", align: "center" },
          { key: "status", header: "Status", align: "center", accessor: p => { const status = statusFor(p.replacementDate, today); return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${status.color}`}>{status.label}</span>; } },
          { key: "actions", header: "Actions", align: "center" as const, accessor: (p: Part) => <div className="flex justify-center gap-1"><button type="button" title="Part repair guides" aria-label={`Repair guides for ${p.name}`} onClick={() => setGuidePart(p)} className="inline-flex size-11 items-center justify-center rounded-lg text-brand-600 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-gray-800"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6" /></svg></button><button type="button" aria-label={`Repair history for ${p.name}`} title="Repair history" onClick={() => setHistoryPart(p)} className="inline-flex size-11 items-center justify-center rounded-lg text-brand-600 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-gray-800"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" /></svg></button>{manage && <><ActionButton kind="edit" label="Edit part" disabled={action.busy} onClick={() => openForm(p)} /><ActionButton kind="delete" label="Delete part" disabled={action.busy} onClick={() => void remove(p)} /></>}</div> },
        ]} />
    {guidePart && <RepairGuides machineId={machineId} partId={guidePart.id} partName={guidePart.name} manage={manage} onClose={() => setGuidePart(null)} />}
    {historyPart && <PartHistory machineId={machineId} part={historyPart} manage={manage} onClose={() => { setHistoryPart(null); setVersion(v => v + 1); }} />}
    <Modal isOpen={form} onClose={() => { if (!action.busy) setForm(false); }} className="mx-4 max-h-[90vh] max-w-xl overflow-y-auto p-6"><div role="dialog" aria-modal="true" aria-labelledby="part-form-title" className="space-y-5"><h2 id="part-form-title" className="text-lg font-semibold">{editing ? "Edit part" : "Add part"}</h2><p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">Machine: <strong>{machineName}</strong>{locationName && <span> | Location: {locationName}</span>}</p><Field label="Asset / part name" value={name} onChange={setName} disabled={action.busy} /><DateField label="Installed date" value={installed} onChange={setInstalled} />{!editing && <div><DateField label="Last replaced (optional)" value={lastReplaced} onChange={setLastReplaced} minDate={installed || undefined} disabled={action.busy} />{lastReplaced && <button type="button" className="mt-1 text-sm text-brand-600 hover:underline" onClick={() => setLastReplaced("")}>Clear date</button>}</div>}<div className="grid gap-4 sm:grid-cols-2"><Field label="Service life" type="number" value={life} onChange={setLife} min="1" step={1} disabled={action.busy} /><SelectField label="Unit" value={unit} onChange={value => setUnit(value as Part["lifeUnit"])} options={[{ value: "DAYS", label: "Days" }, { value: "MONTHS", label: "Months" }, { value: "YEARS", label: "Years" }]} disabled={action.busy} /></div><div><label htmlFor="part-pdf" className="mb-2 block text-sm font-medium">Repair guide PDF (optional)</label><input id="part-pdf" type="file" accept=".pdf,application/pdf" disabled={action.busy} onChange={event => { const selected = event.target.files?.[0]; if (selected && (!selected.name.toLowerCase().endsWith(".pdf") || selected.size < 5 || selected.size > 1 * 1024 * 1024)) { setPdf(null); setPdfError("Choose a PDF file up to 1 MB."); event.target.value = ""; } else { setPdf(selected ?? null); setPdfError(""); } }} className="block w-full text-sm text-gray-500 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-brand-700 dark:file:bg-gray-800 dark:file:text-brand-300" /><p className="mt-1 text-xs text-gray-500">PDF only, up to 1 MB. View or manage uploaded files using the repair guides button.</p>{pdfError && <p className="mt-1 text-sm text-red-600" role="alert">{pdfError}</p>}</div><p className="text-sm text-gray-500">Record repairs or replacements in part history. The next replacement is calculated from the latest replacement date.</p><div className="flex justify-end gap-3"><Button size="sm" disabled={action.busy || !!pdfError || !name.trim() || name.trim().length > 150 || !installed || (!!lastReplaced && lastReplaced < installed) || !Number.isInteger(Number(life)) || Number(life) < 1 || Number(life) > 36500} onClick={() => void save()}>Save</Button></div></div></Modal>
  </div>;
}
