"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Modal } from "@/components/ui/modal";
import { Button, Notice, request, type Master, type Masters } from "./shared";

type ImportRow = { date: string; machineId: number; shiftId: number; productId: number; excludedMinutes: number; offProduction: boolean; reason: string; batchNumber: string; lotNumber: string; machine: string; shift: string; product: string };
const payloadFor = (rows: ImportRow[]) => rows.map(row => ({ date: row.date, machineId: row.machineId, shiftId: row.shiftId, productId: row.productId, excludedMinutes: row.excludedMinutes, offProduction: row.offProduction, reason: row.reason, batchNumber: row.batchNumber, lotNumber: row.lotNumber }));

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let value = ""; let quoted = false; let afterQuote = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') { quoted = false; afterQuote = true; }
      else value += c;
    } else if (c === '"' && !value && !afterQuote) quoted = true;
    else if (c === ',') { row.push(value); value = ""; afterQuote = false; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(value); rows.push(row); row = []; value = ""; afterQuote = false; }
    else if (afterQuote && !/\s/.test(c)) throw new Error("Invalid CSV: unexpected text after a quoted field.");
    else if (c === '"') throw new Error("Invalid CSV: unexpected quote.");
    else if (!afterQuote) value += c;
  }
  if (quoted) throw new Error("Invalid CSV: a quoted field was not closed.");
  if (value || row.length || afterQuote) { row.push(value); rows.push(row); }
  return rows.filter(r => r.some(cell => cell.trim()));
}

function normalize(value: string) { return value.trim().toLocaleLowerCase(); }
function resolve(items: Master[], name: string, label: string, row: number) {
  const matches = items.filter(item => normalize(item.name) === normalize(name));
  if (matches.length !== 1) throw new Error(`Row ${row}: ${label} "${name}" ${matches.length ? "matches more than one record" : "was not found"}.`);
  return matches[0].id;
}
function downloadTemplate() {
  const csv = "Date,Machine / line,Shift,Product,Mode,Reason,Batch,Lot Number\r\n";
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = "production-plan-template.csv"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ProductionPlanImport({ masters, onImported, disabled }: { masters: Masters; onImported: () => void; disabled?: boolean }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false); const [rows, setRows] = useState<ImportRow[]>([]); const [fileName, setFileName] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
    setError(""); setSuccess(""); setRows([]); setFileName(file.name); setOpen(true);
    try {
      if (!file.name.toLowerCase().endsWith(".csv") || file.size > 48000) throw new Error("Choose a CSV file no larger than 48 KB.");
      const records = parseCsv((await file.text()).replace(/^\uFEFF/, ""));
      if (records.length < 2 || records.length > 101) throw new Error("The file must contain a header and between 1 and 100 plans.");
      const headers = records[0].map(normalize);
      if (new Set(headers).size !== headers.length) throw new Error("CSV contains duplicate column names.");
      for (const key of ["date", "machine / line", "shift", "product"]) if (!headers.includes(key)) throw new Error(`Missing column: ${key}. Download the template for the required format.`);
      const index = (key: string) => headers.indexOf(key);
      const value = (row: string[], key: string) => index(key) < 0 ? "" : (row[index(key)] ?? "").trim();
      const seen = new Set<string>();
      const parsed = records.slice(1).map((cells, i) => {
        const n = i + 2; if (cells.length !== headers.length) throw new Error(`Row ${n}: the number of columns does not match the header.`);
        const date = value(cells, "date"), machine = value(cells, "machine / line"), shift = value(cells, "shift"), product = value(cells, "product"), mode = value(cells, "mode") || "Production", reason = value(cells, "reason"), batchNumber = value(cells, "batch"), lotNumber = value(cells, "lot number");
        const parsedDate = new Date(`${date}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || Number(date.slice(0, 4)) < 2000 || Number(date.slice(0, 4)) > 2100) throw new Error(`Row ${n}: date must be a valid YYYY-MM-DD between 2000 and 2100.`);
        if (!['production', 'off production'].includes(normalize(mode))) throw new Error(`Row ${n}: mode must be Production or OFF Production.`);
        const offProduction = normalize(mode) === "off production"; if (offProduction && !reason) throw new Error(`Row ${n}: OFF Production requires a reason.`);
        if (reason.length > 500 || batchNumber.length > 100 || lotNumber.length > 100) throw new Error(`Row ${n}: reason, batch, or lot number is too long.`);
        const machineId = resolve(masters.machines, machine, "Machine / line", n), shiftId = resolve(masters.shifts, shift, "Shift", n), productId = resolve(masters.products, product, "Product", n);
        const key = `${date}/${machineId}/${shiftId}`; if (seen.has(key)) throw new Error(`Row ${n}: the file contains a duplicate date, machine, and shift.`); seen.add(key);
        return { date, machineId, shiftId, productId, excludedMinutes: 0, offProduction, reason, batchNumber, lotNumber, machine, shift, product };
      });
      const body = payloadFor(parsed);
      if (new TextEncoder().encode(JSON.stringify(body)).length > 60000) throw new Error("The import data is too large. Split it into smaller files.");
      setRows(parsed);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to read the CSV file."); }
  }
  async function submit() {
    if (busy || !rows.length) return; setBusy(true); setError("");
    try { await request("/workflow/plans/import", "POST", payloadFor(rows)); setSuccess(`${rows.length} plans imported successfully.`); setOpen(false); setRows([]); onImported(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to import plans."); }
    finally { setBusy(false); }
  }
  return <><input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" onChange={e => void selectFile(e)} /><Button size="sm" variant="outline" className="h-10" disabled={disabled} onClick={() => fileInput.current?.click()}>Import CSV</Button><Button size="sm" variant="outline" className="h-10" onClick={downloadTemplate}>Template</Button>{success && <span role="status" className="text-sm text-success-600">{success}</span>}
    <Modal isOpen={open} onClose={() => { if (!busy) setOpen(false); }} showCloseButton={false} className="mx-4 max-h-[90vh] max-w-4xl overflow-y-auto p-6">
      <div role="dialog" aria-modal="true" aria-labelledby="import-plan-title" className="space-y-5"><h2 id="import-plan-title" className="text-lg font-semibold">Import Production Plans</h2><p className="text-sm text-gray-500">{fileName} · {rows.length} plans. New plans are created as drafts; break and planned downtime are calculated automatically. If any row fails, no plans are saved.</p>{error && <Notice error>{error}</Notice>}
        {rows.length > 0 && <div className="max-h-80 overflow-auto rounded-lg border border-gray-200 dark:border-gray-700"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr>{["Date", "Machine / line", "Shift", "Product", "Mode"].map(x => <th key={x} className="px-3 py-2">{x}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i} className="border-t border-gray-100 dark:border-gray-700"><td className="px-3 py-2">{row.date}</td><td className="px-3 py-2">{row.machine}</td><td className="px-3 py-2">{row.shift}</td><td className="px-3 py-2">{row.product}</td><td className="px-3 py-2">{row.offProduction ? "OFF Production" : "Production"}</td></tr>)}</tbody></table></div>}
        <div className="flex justify-end gap-3"><Button size="sm" variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button><Button size="sm" disabled={busy || !rows.length || !!error} onClick={() => void submit()}>{busy ? "Importing..." : "Import plans"}</Button></div>
      </div>
    </Modal>
  </>;
}
