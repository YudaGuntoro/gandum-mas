"use client";
import ClearIcon from "@/components/common/ClearIcon";
import { ActionLink } from "./ActionIcon";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import Image from "next/image";
import { Modal } from "@/components/ui/modal";
import ComponentCard from "@/components/common/ComponentCard";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DataTable, { type DataTableColumn } from "@/components/common/DataTable";
import DatePicker from "@/components/form/date-picker";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import Badge from "@/components/ui/badge/Badge";
import Button from "@/components/ui/button/Button";
import { DownloadIcon } from "@/icons";
import { useToast } from "@/context/ToastContext";
import { readResponseBody, responseMessage } from "@/lib/httpResponse";
import { getApiBaseUrl } from "@/lib/api";
import { clearAuthSession, getStoredUser, redirectToSignIn } from "@/lib/auth";

export { ComponentCard, Button };
export type Master = { id: number; name: string; entityId?: string | null; locationId?: number | null; locationName?: string; idealCycleSeconds?: number; unit?: string; capacityPerHour?: number | null; standardSpeedPpm?: number | null; minSpeedPpm?: number | null; maxSpeedPpm?: number | null; setupMinutes?: number | null; startTime?: string; endTime?: string; breakMinutes?: number; breakStartTime?: string | null; useBreakSchedules?: boolean; countsForOee?: boolean; category?: string | null; causeGroup?: string | null };
export type Masters = { locations: Master[]; machines: Master[]; products: Master[]; shifts: Master[]; downtimeTypes: Master[]; breakSchedules: Master[]; shiftBreaks: { shiftId: number; breakScheduleId: number }[] };
export type Plan = { id: number; date: string; machineId: number; productId: number; shiftId: number; plannedMinutes: number; idealCycleSeconds: number; unit: string; totalCount: number; goodCount: number; status: string; defectReason: string; productionCompletedAt?: string | null; createdBy: string; reviewedBy?: string; reviewedAt?: string; reviewNote?: string; schedule?: { grossMinutes: number; excludedMinutes: number; offProduction: boolean; reason: string; batchNumber: string; lotNumber?: string; productionOrder?: string; breakStartAt?: string | null; breakEndAt?: string | null } };
export type Row = { plan: Plan; machine: string; product: string; shift: string; downtimeMinutes: number; runMinutes: number; availability: number | null; performance: number | null; quality: number | null; oee: number | null };
export type WeightedOeePeriod = { periodStart: string; periodEnd: string; shiftId: number | null; shift: string | null; plans: number; plannedMinutes: number; oee: number | null; unavailableReason: string | null };
export type Summary = { plannedMinutes: number; downtimeMinutes: number; runMinutes: number; totalCount: number | null; goodCount: number | null; availability: number | null; performance: number | null; quality: number | null; oee: number | null; unit?: string };
export type Downtime = { id: number; planId: number; isMachineEvent?: boolean; repair?: { repairStartAt: string; repairEndAt: string; cause: string; actionTaken: string; recordedBy: string } | null; downtimeTypeId: number; startAt: string; endAt: string; reason: string; machineState?: string | null; verified: boolean; verifiedBy?: string; durationMinutes: number; machine: string; shift: string; date: string; status: string };
export const emptyMasters: Masters = { locations: [], machines: [], products: [], shifts: [], downtimeTypes: [], breakSchedules: [], shiftBreaks: [] };
export const fieldClass = "h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-400 focus:outline-none focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";
export const number = (value?: number | null) => value == null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: 4 });
export const percent = (value?: number | null) => value == null ? "—" : `${(value * 100).toFixed(2)}%`;
export const localDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export function permissions() { const role = getStoredUser()?.role; return { manage: role === "ADMIN" || role === "SUPERVISOR", operate: ["ADMIN", "SUPERVISOR", "OPERATOR"].includes(role ?? "") }; }

export async function responseError(response: Response): Promise<string> {
  return responseMessage(await readResponseBody(response), response.status);
}

export async function request<T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try { response = await fetch(`${getApiBaseUrl()}/api/oee${path}`, { method, credentials: "include", signal, headers: { "X-Requested-With": "XMLHttpRequest", ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch (error) { if (error instanceof Error && error.name === "AbortError") throw error; throw new Error("Cannot connect to the backend. Check your connection and the API service."); }
  if (response.status === 401) { clearAuthSession(); redirectToSignIn(); throw new Error("Your session has expired. Please sign in again."); }
  const data = await readResponseBody(response);
  if (!response.ok) throw new Error(responseMessage(data, response.status));
  return data as T;
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function run(action: () => Promise<unknown>, success = "Data saved successfully.") {
    if (busy) return false;
    setBusy(true);
    try { await action(); if (success) toast.success({ message: success }); return true; }
    catch (e) { toast.error({ message: e instanceof Error ? e.message : "An error occurred.", duration: 0 }); return false; }
    finally { setBusy(false); }
  }
  return { busy, run, notice: null };
}

export function useReport(initial: Partial<{ from: string; to: string; machineId: string; locationId: string; shiftId: string; productId: string; status: string }> = {}) {
  const [filters, setFilters] = useState({ from: "", to: "", machineId: "", locationId: "", shiftId: "", productId: "", status: "", ...initial });
  const [masters, setMasters] = useState<Masters>(emptyMasters);
  const [data, setData] = useState<{ rows: Row[]; summary: Summary | null; shiftOee: WeightedOeePeriod[]; weeklyOee: WeightedOeePeriod[]; monthlyOee: WeightedOeePeriod[] }>({ rows: [], summary: null, shiftOee: [], weeklyOee: [], monthlyOee: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([request<Masters>("/masters", "GET", undefined, controller.signal), request<{ rows: Row[]; summary: Summary; shiftOee: WeightedOeePeriod[]; weeklyOee: WeightedOeePeriod[]; monthlyOee: WeightedOeePeriod[] }>(`/report?${query}`, "GET", undefined, controller.signal)])
      .then(([m, r]) => { if (controller.signal.aborted) return; setMasters({ ...m, machines: m.machines.map(machine => ({ ...machine, locationName: m.locations.find(location => location.id === machine.locationId)?.name })) }); setData(r); setError(""); })
      .catch(e => { if (!controller.signal.aborted) { setError(e.message); setData({ rows: [], summary: null, shiftOee: [], weeklyOee: [], monthlyOee: [] }); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, version]);
  const refresh = () => { setLoading(true); setVersion(v => v + 1); };
  const update = (key: keyof typeof filters, value: string) => { setLoading(true); setFilters(f => ({ ...f, [key]: value, ...(key === "locationId" ? { machineId: "" } : {}) })); };
  return { ...data, filters, masters, query, loading, error, refresh, update, refreshKey: version };
}
export type ReportState = ReturnType<typeof useReport>;
export function Page({ title, children }: { title: string; children: ReactNode }) {
  return <div className="min-w-0 space-y-5 text-gray-800 dark:text-white/90"><PageBreadcrumb pageTitle={title} />{children}</div>;
}
export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  const toast = useToast();
  useEffect(() => { if (error && typeof children === "string" && children) toast.error({ message: children, duration: 0 }); }, [error, children, toast]);
  if (error && typeof children === "string") return null;
  return <div role={error ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm ${error ? "border-error-200 bg-error-50 text-error-700 dark:border-error-900 dark:bg-error-500/10 dark:text-error-300" : "border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-900 dark:bg-brand-500/10 dark:text-brand-200"}`}>{children}</div>;
}
export function ToastNotice({ message }: { message: string }) { const toast = useToast(); useEffect(() => { if (message) toast.success({ message }); }, [message, toast]); return null; }
export function Field({ label, value, onChange, type = "text", disabled = false, min, max, step = 0.0001 }: { label: string; value: string; onChange: (v: string) => void; type?: string; disabled?: boolean; min?: string; max?: string; step?: number }) {
  const id = useId();
  if (type === "datetime-local" || type === "date") return <DateField label={label} value={value} onChange={onChange} time={type === "datetime-local"} disabled={disabled} minDate={min} maxDate={max} />;
  return <div><Label htmlFor={id}>{label}</Label><Input id={id} type={type} value={value} disabled={disabled} min={min ?? "0"} max={max} step={step} onChange={e => onChange(e.target.value)} /></div>;
}
export function SelectField({ label, value, onChange, options, placeholder = "Select", disabled = false }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; placeholder?: string | null; disabled?: boolean }) {
  const id = useId();
  return <div><Label htmlFor={id}>{label}</Label><select id={id} className={fieldClass} value={value} onChange={e => onChange(e.target.value)} disabled={disabled}>{placeholder !== null && <option value="">{placeholder}</option>}{options.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select></div>;
}
export const options = (items: Master[]) => items.map(x => ({ value: String(x.id), label: x.locationName ? `${x.locationName} - ${x.name}` : x.name }));
export function DateField({ label, value, onChange, time = false, disabled = false, inline = false, minDate, maxDate }: { label: string; value: string; onChange: (v: string) => void; time?: boolean; disabled?: boolean; inline?: boolean; minDate?: string; maxDate?: string }) {
  const id = useId();
  const change = useCallback((_: Date[], text: string) => onChange(text), [onChange]);
  return inline ? <div className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"><label htmlFor={id}>{label}</label><div className="w-44"><DatePicker id={id} altInput altFormat="d/m/Y" defaultDate={value || undefined} onChange={change} disabled={disabled} className="h-10" placeholder="Select date" /></div></div> : <DatePicker id={id} altInput altFormat={time ? "d/m/Y H:i" : "d/m/Y"} label={label} defaultDate={value || undefined} onChange={change} disabled={disabled} minDate={minDate} maxDate={maxDate} enableTime={time} dateFormat={time ? "Y-m-d\\TH:i" : undefined} placeholder={time ? "Select date and time" : "Select date"} />;
}
export function DateRangeField({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const id = useId();
  return <div className="relative min-w-0"><DatePicker id={id} altInput altFormat="d/m/Y" label="Date" mode="range" placeholder="Select start and end dates" defaultDate={from && to ? `${from} to ${to}` : ""} className="pr-20" onChange={(dates, _text, picker) => { if (dates.length === 2) onChange(picker.formatDate(dates[0], "Y-m-d"), picker.formatDate(dates[1], "Y-m-d")); else if (!dates.length) onChange("", ""); }} />{(from || to) && <button type="button" aria-label="Clear date" title="Clear dates" className="absolute bottom-3 right-10 flex h-5 w-5 items-center justify-center rounded text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800" onClick={() => onChange("", "")}><ClearIcon /></button>}</div>;
}
export const machinesForLocation = (masters: Masters, locationId: string) => masters.machines.filter(machine => !locationId || (locationId === "0" ? !machine.locationId : String(machine.locationId) === locationId));
export const locationOptions = (masters: Masters) => [{ value: "0", label: "Not assigned" }, ...options(masters.locations)];
export function ReportFilters({ report, showStatus = false, actions, compact = false, approvalStatusesOnly = false }: { report: ReportState; showStatus?: boolean; actions?: ReactNode; compact?: boolean; approvalStatusesOnly?: boolean }) {
  return <><ComponentCard title="Filters"><div className={`grid gap-4 sm:grid-cols-2 ${compact ? "xl:grid-cols-[repeat(5,minmax(0,1fr))_auto]" : showStatus || actions ? "xl:grid-cols-3" : "xl:grid-cols-5"}`}><DateRangeField from={report.filters.from} to={report.filters.to} onChange={(from, to) => { report.update("from", from); report.update("to", to); }} /><SelectField label="Location" value={report.filters.locationId} onChange={v => report.update("locationId", v)} options={locationOptions(report.masters)} placeholder="All locations" /><SelectField label="Machine / line" value={report.filters.machineId} onChange={v => report.update("machineId", v)} options={options(machinesForLocation(report.masters, report.filters.locationId))} placeholder="All machines" /><SelectField label="Shift" value={report.filters.shiftId} onChange={v => report.update("shiftId", v)} options={options(report.masters.shifts)} placeholder="All shifts" /><SelectField label="Product" value={report.filters.productId} onChange={v => report.update("productId", v)} options={options(report.masters.products)} placeholder="All products" />{showStatus && <SelectField label="Report status" value={report.filters.status} onChange={v => report.update("status", v)} options={[{ value: "APPROVED", label: "Approved" }, { value: "PENDING", label: "Awaiting approval" }, ...(approvalStatusesOnly ? [] : [{ value: "DRAFT", label: "Draft" }, { value: "REJECTED", label: "Needs correction" }])]} placeholder={approvalStatusesOnly ? null : "All statuses"} />}{actions && <div className="flex items-end">{actions}</div>}</div></ComponentCard>{report.error && <Notice error>{report.error}</Notice>}</>;
}
export function Status({ value }: { value: string }) { return <Badge size="sm" color={value === "APPROVED" ? "success" : value === "REJECTED" ? "error" : value === "PENDING" ? "warning" : "light"}>{({ APPROVED: "Approved", REJECTED: "Needs correction", PENDING: "Awaiting approval", DRAFT: "Draft" } as Record<string, string>)[value] || value}</Badge>; }
export function Metrics({ summary, rows, loading = false }: { summary: Summary | null; rows: Row[]; loading?: boolean }) {
  const [selected, setSelected] = useState<string | null>(null);
  const titleId = useId();
  const metrics = [
    { name: "OEE", value: summary?.oee, image: "oee", border: "border-orange-300 dark:border-orange-700" },
    { name: "Availability", value: summary?.availability, image: "availability", border: "border-sky-300 dark:border-sky-700" },
    { name: "Performance", value: summary?.performance, image: "performance", border: "border-amber-300 dark:border-amber-700" },
    { name: "Quality", value: summary?.quality, image: "quality", border: "border-emerald-300 dark:border-emerald-700" },
  ];
  const idealMinutes = rows.reduce((sum, row) => sum + row.plan.idealCycleSeconds * row.plan.totalCount / 60, 0);
  const unit = summary?.unit === "mixed" ? "" : summary?.unit || "unit";
  const details: Record<string, { formula: string; inputs: [string, string][]; explanation: string }> = {
    OEE: { formula: "Availability × Performance × Quality", inputs: [["Availability", percent(summary?.availability)], ["Performance", percent(summary?.performance)], ["Quality", percent(summary?.quality)]], explanation: "The three factors are calculated from the production plans, verified downtime and production results in the current filters." },
    Availability: { formula: "Run time ÷ Planned production time × 100", inputs: [["Planned production time", `${number(summary?.plannedMinutes)} min`], ["Verified downtime counted for OEE", `${number(summary?.downtimeMinutes)} min`], ["Run time", `${number(summary?.runMinutes)} min`]], explanation: "Run time = planned production time − verified downtime counted for OEE. Planned production time comes from the selected plans." },
    Performance: { formula: "Ideal production time ÷ Run time × 100", inputs: [["Ideal production time", `${number(idealMinutes)} min`], ["Run time", `${number(summary?.runMinutes)} min`]], explanation: "Ideal production time is the sum of each plan’s ideal cycle time × total output ÷ 60. Each plan keeps the cycle time saved when it was created." },
    Quality: { formula: "Good output ÷ Total output × 100", inputs: [["Good output / OK", `${number(summary?.goodCount)} ${unit}`.trim()], ["Total output (OK + NG)", `${number(summary?.totalCount)} ${unit}`.trim()]], explanation: "Output quantities come from the production results for the selected plans." },
  };
  const current = metrics.find(metric => metric.name === selected);
  const detail = selected ? details[selected] : null;
  const chartColors: Record<string, string> = { OEE: "#d85e00", Availability: "#0284c7", Performance: "#d99a19", Quality: "#059669" };
  return <><div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{metrics.map(({ name, value, image, border }) => <button type="button" key={name} disabled={loading} aria-label={`View ${name} calculation`} onClick={() => setSelected(name)} className={`min-w-0 rounded-xl border-2 bg-white p-4 text-left shadow-theme-xs transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-wait dark:bg-gray-900 sm:p-5 ${border}`}><div className="flex items-center justify-between gap-2"><p className="text-xs font-medium text-gray-600 sm:text-sm dark:text-gray-400">{name}</p><Image src={`/images/oee-metrics/${image}.svg`} alt="" aria-hidden="true" width={64} height={64} className="size-10 shrink-0 object-contain sm:size-11" /></div><p className="mt-3 text-2xl font-semibold tabular-nums text-gray-900 sm:text-3xl dark:text-white">{loading ? "…" : percent(value)}</p>{typeof value === "number" && value > 1 && <p className="mt-2 text-xs text-warning-700 dark:text-warning-400">Above 100%. Check cycle time and quantities.</p>}</button>)}</div>
    <Modal isOpen={!!current && !!detail} onClose={() => setSelected(null)} showCloseButton={false} className="mx-4 max-h-[90dvh] max-w-xl overflow-y-auto p-5 sm:p-7">
      {current && detail && <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="space-y-5 text-gray-800 dark:text-gray-100"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600 dark:text-brand-300">OEE overview</p><h2 id={titleId} className="mt-1 text-2xl font-semibold tracking-tight">{current.name}</h2></div><button type="button" aria-label="Close calculation details" onClick={() => setSelected(null)} className="inline-flex size-11 items-center justify-center rounded-full bg-gray-100 text-2xl text-gray-500 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700">×</button></div>
        <div className="flex flex-col items-center gap-5 rounded-2xl border border-gray-200 p-5 dark:border-gray-700 sm:flex-row sm:gap-7 sm:p-6">
          <div role="img" aria-label={current.value != null && current.value >= 0 && current.value <= 1 ? `${current.name} ${percent(current.value)} out of 100%` : `${current.name}: ${percent(current.value)}`} className="relative flex size-36 shrink-0 items-center justify-center">
            <svg aria-hidden="true" viewBox="0 0 128 128" className="absolute inset-0 size-full -rotate-90"><circle cx="64" cy="64" r="54" fill="none" stroke="currentColor" strokeWidth="10" className="text-gray-200 dark:text-gray-700" />{current.value != null && current.value > 0 && current.value <= 1 && <circle cx="64" cy="64" r="54" fill="none" stroke={chartColors[current.name]} strokeWidth="10" strokeLinecap={current.value < 1 ? "round" : "butt"} strokeDasharray={`${current.value * 339.292} 339.292`} />}</svg>
            <div className="text-center"><p className="text-2xl font-bold tracking-tight tabular-nums text-gray-900 dark:text-white">{percent(current.value)}</p><p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{current.name}</p></div>
          </div>
          <div className="min-w-0 flex-1 text-center sm:text-left"><p className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Formula</p><p className="mt-2 text-base font-semibold leading-6 text-gray-900 dark:text-white">{detail.formula}</p>{current.value != null && (current.value > 1 || current.value < 0) ? <p className="mt-3 text-xs leading-5 text-amber-700 dark:text-amber-300">The value is outside 0–100%; a proportional chart is unavailable. Check the source data.</p> : <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-gray-600 shadow-sm dark:bg-gray-800 dark:text-gray-300"><span className="size-2 rounded-full" style={{ backgroundColor: chartColors[current.name] }} />{current.value == null ? "Awaiting data" : "Result out of 100%"}</div>}</div>
        </div>
        <div><h3 className="mb-3 text-sm font-semibold text-gray-900 dark:text-white">Calculation breakdown</h3><dl className="divide-y divide-gray-100 rounded-xl border border-gray-200 px-4 dark:divide-gray-800 dark:border-gray-700">{detail.inputs.map(([label, value]) => <div key={label} className="flex items-center justify-between gap-4 py-3 text-sm"><dt className="text-gray-600 dark:text-gray-400">{label}</dt><dd className="text-right font-semibold tabular-nums">{value}</dd></div>)}<div className="flex items-center justify-between gap-4 py-4"><dt className="font-semibold">{current.name}</dt><dd className="text-xl font-bold tabular-nums" style={{ color: chartColors[current.name] }}>{percent(current.value)}</dd></div></dl></div>
        <details className="text-sm"><summary className="cursor-pointer font-medium text-brand-600 dark:text-brand-300">View data sources</summary><p className="mt-3 leading-6 text-gray-600 dark:text-gray-400">{detail.explanation}</p>{selected === "Performance" && rows.length > 0 && <div className="mt-3 max-h-60 space-y-3 overflow-y-auto">{rows.map(row => <div key={row.plan.id} className="border-t border-gray-100 pt-3 dark:border-gray-800"><p className="font-medium">{row.plan.date.slice(0, 10)} · {row.machine} · {row.shift} · {row.product}</p><p className="mt-1 text-gray-600 dark:text-gray-400">{number(row.plan.idealCycleSeconds)} sec/{row.plan.unit} × {number(row.plan.totalCount)} {row.plan.unit} ÷ 60 = {number(row.plan.idealCycleSeconds * row.plan.totalCount / 60)} min</p></div>)}</div>}<p className="mt-3 text-xs text-gray-500 dark:text-gray-400">Values are rounded for display; calculations use unrounded values.</p></details>
        {summary?.unit === "mixed" && (selected === "Quality" || selected === "OEE") && <Notice>Select one product or matching units to calculate this value.</Notice>}{current.value == null && summary?.unit !== "mixed" && <Notice>Not enough data to calculate this value for the selected filters.</Notice>}
        {rows.some(row => row.plan.status !== "APPROVED") && <p className="text-xs text-amber-800 dark:text-amber-300">Includes unapproved reports.</p>}
      </div>}
    </Modal></>;
}
export function Records<T extends object>({ title, description, rows, columns, loading = false, minWidth, actions, titleActions, toolbarRight, initialLimit = 10, showSearch = true, onSearchChange, onRowClick }: { title: string; description?: string; rows: T[]; columns: DataTableColumn<T>[]; loading?: boolean; minWidth?: string; actions?: ReactNode; titleActions?: ReactNode; toolbarRight?: ReactNode; initialLimit?: number; showSearch?: boolean; onSearchChange?: (value: string) => void; onRowClick?: (row: T) => void }) {
  const [search, setSearch] = useState(""); const [page, setPage] = useState(1); const [limit, setLimit] = useState(initialLimit);
  const filtered = rows.filter(row => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  const totalPage = Math.max(1, Math.ceil(filtered.length / limit)); const current = Math.min(page, totalPage);
  const alignedColumns = columns.map(column => (column.header === "Action" || column.header === "Actions") && !column.align ? { ...column, align: "center" as const } : column);
  return <DataTable onRowClick={onRowClick} title={title} description={description} titleActions={titleActions} data={filtered.slice((current - 1) * limit, current * limit)} columns={alignedColumns} minWidth={minWidth} actions={actions} toolbarRight={toolbarRight} isLoading={loading} emptyMessage="No matching records found." searchValue={search} onSearchChange={showSearch ? v => { setSearch(v); onSearchChange?.(v); setPage(1); } : undefined} searchPlaceholder="Search records…" onLimitChange={v => { setLimit(v); setPage(1); }} onPageChange={setPage} pagination={{ page: current, limit, total: filtered.length, totalPage }} />;
}
export function machineLocation(masters: Masters, id: number): string {
  const machine = masters.machines.find(item => item.id === id);
  return machine?.locationName || masters.locations.find(item => item.id === machine?.locationId)?.name || "Not assigned";
}
export function machineName(masters: Masters, id: number, fallback = ""): string {
  return masters.machines.find(item => item.id === id)?.name || fallback;
}
export const baseColumns = (masters: Masters): DataTableColumn<Row>[] => [
  { key: "date", header: "Date", accessor: r => r.plan.date.slice(0, 10) }, { key: "location", header: "Location", accessor: r => machineLocation(masters, r.plan.machineId) }, { key: "machine", header: "Machine / line", accessor: r => machineName(masters, r.plan.machineId, r.machine) }, { key: "shift", header: "Shift" }, { key: "product", header: "Product" },
  { key: "status", header: "Status", accessor: r => <Status value={r.plan.status} /> },
];
export function PlanLink({ row, path = "/reports/production-summary" }: { row: Row; path?: string }) { return <ActionLink kind="view" label="Details" href={`${path}?plan=${row.plan.id}`} />; }
export function ExportButton({ kind, query, disabled = false, planningStyle = false }: { kind: string; query: string; disabled?: boolean; planningStyle?: boolean }) {
  const action = useAction();
  async function download() {
    const response = await fetch(`${getApiBaseUrl()}/api/oee/export/${kind}?${query}`, { credentials: "include", headers: { "X-Requested-With": "XMLHttpRequest" } });
    if (response.status === 401) { clearAuthSession(); redirectToSignIn(); throw new Error("Session expired."); }
    if (!response.ok) throw new Error(await responseError(response));
    const url = URL.createObjectURL(await response.blob()); const a = document.createElement("a");
    const filter = new URLSearchParams(query); a.href = url; a.download = `gandum-mas-${kind}-${filter.get("from") || "start"}-${filter.get("to") || "end"}.xlsx`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="space-y-2"><Button size="sm" variant="outline" className={planningStyle ? "h-10 !bg-white !text-brand-700 !ring-brand-300 hover:!bg-brand-50 dark:!bg-gray-900 dark:!text-brand-300 dark:!ring-brand-700 dark:hover:!bg-gray-800" : undefined} startIcon={planningStyle ? <Image src="/images/file-actions/export-xlsx.png" alt="" width={24} height={24} className="h-6 w-6 object-contain" /> : <DownloadIcon />} disabled={disabled || action.busy} onClick={() => void action.run(download, "Excel file created successfully.")}>{planningStyle ? "Download" : "Export Excel"}</Button>{action.notice}</div>;
}
