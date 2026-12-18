"use client";
import Image from "next/image";
import { getApiBaseUrl } from "@/lib/api";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Modal } from "@/components/ui/modal";
import { Button, Notice, ToastNotice, request, responseError, machineLocation, machineName, type Master, type Masters } from "./shared";

type ImportRow = { date: string; machineId: number; shiftId: number; productId: number; excludedMinutes: number; offProduction: boolean; reason: string; batchNumber: string; lotNumber: string; productionOrder: string; machine: string; shift: string; product: string };
const payloadFor = (rows: ImportRow[]) => rows.map(row => ({ date: row.date, machineId: row.machineId, shiftId: row.shiftId, productId: row.productId, excludedMinutes: row.excludedMinutes, offProduction: row.offProduction, reason: row.reason, batchNumber: row.batchNumber, lotNumber: row.lotNumber, productionOrder: row.productionOrder }));

function normalize(value: string) { return value.trim().toLocaleLowerCase(); }
function resolve(items: Master[], name: string, label: string, row: number) {
  const matches = items.filter(item => normalize(item.name) === normalize(name) || (item.locationName && normalize(`${item.locationName} - ${item.name}`) === normalize(name)));
  if (matches.length !== 1) throw new Error(`Row ${row}: ${label} "${name}" ${matches.length ? "matches more than one record" : "was not found"}.`);
  return matches[0].id;
}
export default function ProductionPlanImport({ masters, onImported, disabled }: { masters: Masters; onImported: () => void; disabled?: boolean }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false); const [rows, setRows] = useState<ImportRow[]>([]); const [fileName, setFileName] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(""); const [dragging, setDragging] = useState(false);
  function openUpload() { setRows([]); setFileName(""); setError(""); setSuccess(""); setDragging(false); setOpen(true); }
  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = ""; if (file) void readFile(file);
  }
  function dropFile(event: DragEvent<HTMLDivElement>) {
    event.preventDefault(); setDragging(false); if (busy) return;
    if (event.dataTransfer.files.length !== 1) { setRows([]); setFileName(""); setError("Choose one XLSX file."); return; }
    void readFile(event.dataTransfer.files[0]);
  }
  async function readFile(file: File) {
    setError(""); setSuccess(""); setRows([]); setFileName(file.name); setBusy(true);
    try {
      if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > 1024 * 1024) throw new Error("Choose an XLSX file up to 1 MB.");
      const form = new FormData(); form.append("file", file);
      const response = await fetch(`${getApiBaseUrl()}/api/oee/workflow/plans/import/preview`, { method: "POST", credentials: "include", headers: { "X-Requested-With": "XMLHttpRequest" }, body: form });
      if (!response.ok) throw new Error(await responseError(response));
      const records = await response.json() as string[][];
      if (records.length < 2 || records.length > 101) throw new Error("The file must contain a header and between 1 and 100 plans.");
      const headers = records[0].map(normalize);
      if (new Set(headers).size !== headers.length) throw new Error("File contains duplicate column names.");
      for (const key of ["date", "machine / line", "shift", "product"]) if (!headers.includes(key)) throw new Error(`Missing column: ${key}. Required columns are Date, Machine / line, Shift, and Product.`);
      const index = (key: string) => headers.indexOf(key);
      const value = (row: string[], key: string) => index(key) < 0 ? "" : (row[index(key)] ?? "").trim();
      const seen = new Set<string>();
      const parsed = records.slice(1).map((cells, i) => {
        const n = i + 2; if (cells.length !== headers.length) throw new Error(`Row ${n}: the number of columns does not match the header.`);
        const date = value(cells, "date"), machine = value(cells, "machine / line"), shift = value(cells, "shift"), product = value(cells, "product"), mode = value(cells, "mode") || "Production", reason = value(cells, "reason"), batchNumber = value(cells, "batch"), lotNumber = value(cells, "lot number"), productionOrder = value(cells, "por");
        const parsedDate = new Date(`${date}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || Number(date.slice(0, 4)) < 2000 || Number(date.slice(0, 4)) > 2100) throw new Error(`Row ${n}: date must be a valid YYYY-MM-DD between 2000 and 2100.`);
        if (!['production', 'off production'].includes(normalize(mode))) throw new Error(`Row ${n}: mode must be Production or OFF Production.`);
        const offProduction = normalize(mode) === "off production"; if (offProduction && !reason) throw new Error(`Row ${n}: OFF Production requires a reason.`);
        if (reason.length > 500 || batchNumber.length > 100 || lotNumber.length > 100 || productionOrder.length > 100) throw new Error(`Row ${n}: reason, batch, lot number, or POR is too long.`);
        const location = value(cells, "location");
        const candidates = !location ? masters.machines : masters.machines.filter(item => normalize(machineLocation(masters, item.id)) === normalize(location));
        const machineId = resolve(candidates, machine, "Machine / line", n), shiftId = resolve(masters.shifts, shift, "Shift", n), productId = resolve(masters.products, product, "Product", n);
        const key = `${date}/${machineId}/${shiftId}`; if (seen.has(key)) throw new Error(`Row ${n}: the file contains a duplicate date, machine, and shift.`); seen.add(key);
        return { date, machineId, shiftId, productId, excludedMinutes: 0, offProduction, reason, batchNumber, lotNumber, productionOrder, machine, shift, product };
      });
      const body = payloadFor(parsed);
      if (new TextEncoder().encode(JSON.stringify(body)).length > 60000) throw new Error("The import data is too large. Split it into smaller files.");
      setRows(parsed);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to read the file."); }
    finally { setBusy(false); }
  }
  async function downloadTemplate() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`${getApiBaseUrl()}/api/oee/workflow/plans/import/template`, { credentials: "include", headers: { "X-Requested-With": "XMLHttpRequest" } });
      if (!response.ok) throw new Error(await responseError(response));
      const url = URL.createObjectURL(await response.blob()); const link = document.createElement("a");
      link.href = url; link.download = "production-plan-template.xlsx"; document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to download template."); }
    finally { setBusy(false); }
  }
  async function submit() {
    if (busy || !rows.length) return; setBusy(true); setError("");
    try { await request("/workflow/plans/import", "POST", payloadFor(rows)); setSuccess(`${rows.length} plans imported successfully.`); setOpen(false); setRows([]); onImported(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to import plans."); }
    finally { setBusy(false); }
  }
  return <><input ref={fileInput} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={e => void selectFile(e)} /><Button size="sm" variant="outline" className="h-10 !bg-white !text-brand-700 !ring-brand-300 hover:!bg-brand-50 dark:!bg-gray-900 dark:!text-brand-300 dark:!ring-brand-700 dark:hover:!bg-gray-800" disabled={disabled} onClick={openUpload}><Image src="/images/file-actions/import-xlsx.png" alt="" width={24} height={24} className="h-6 w-6 object-contain" />Upload</Button>{success && <ToastNotice message={success} />}
    <Modal isOpen={open} onClose={() => { if (!busy) setOpen(false); }} className="mx-4 max-h-[90vh] max-w-4xl overflow-y-auto p-6">
      <div role="dialog" aria-modal="true" aria-labelledby="import-plan-title" className="space-y-5"><div><h2 id="import-plan-title" className="text-lg font-semibold">Upload Production Plans</h2><p className="mt-1 text-sm text-gray-500">Check your production plan data before uploading.</p></div>
        <div onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }} onDrop={dropFile} className={`rounded-xl border-2 border-dashed px-6 py-8 text-center ${dragging ? "border-brand-500 bg-brand-50 dark:bg-gray-800" : "border-gray-300 dark:border-gray-700"}`}>
          <Image src="/images/file-actions/import-xlsx.png" alt="" width={36} height={36} className="mx-auto h-9 w-9 object-contain" />
          <p className="mt-3 text-sm font-medium">Drag and drop your file here</p><p className="mt-1 text-sm text-gray-500">XLSX only, up to 1 MB and 100 plans</p>
          <Button size="sm" variant="outline" className="mt-4" disabled={busy} onClick={() => fileInput.current?.click()}>Browse files</Button>
        </div>
        {fileName && <p className="text-sm text-gray-500">{fileName} - {rows.length} plans ready for review.</p>}{error && <Notice error>{error}</Notice>}
        {rows.length > 0 && <div className="max-h-80 overflow-auto rounded-lg border border-gray-200 dark:border-gray-700"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr>{["Date", "Location", "Machine / line", "Shift", "Product", "Mode"].map(x => <th key={x} className="px-3 py-2 text-center">{x}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i} className="border-t border-gray-100 dark:border-gray-700"><td className="px-3 py-2">{row.date}</td><td className="px-3 py-2">{machineLocation(masters, row.machineId)}</td><td className="px-3 py-2">{machineName(masters, row.machineId, row.machine)}</td><td className="px-3 py-2">{row.shift}</td><td className="px-3 py-2">{row.product}</td><td className="px-3 py-2">{row.offProduction ? "OFF Production" : "Production"}</td></tr>)}</tbody></table></div>}
        <div className="flex flex-wrap justify-end gap-3"><Button size="sm" variant="outline" disabled={busy} onClick={() => void downloadTemplate()}>Download template</Button><Button size="sm" disabled={busy || !rows.length || !!error} onClick={() => void submit()}>{busy ? "Uploading..." : "Upload plans"}</Button></div>
      </div>
    </Modal>
  </>;
}
