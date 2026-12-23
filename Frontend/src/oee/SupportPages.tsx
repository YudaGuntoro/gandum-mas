"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, ComponentCard, Page, Notice, Records, request, permissions } from "./shared";
type Activity = { id: number; occurredAt: string; occurredAtServer: string; actor: string; entity: string; action: string; reference: string };
export function LogsPage() {
  const [logs, setLogs] = useState<Activity[]>([]); const [error, setError] = useState(""); const [loading, setLoading] = useState(true); const [version, setVersion] = useState(0); const allowed = permissions().manage;
  useEffect(() => { if (!allowed) return; const abort = new AbortController(); request<Activity[]>("/workflow/logs", "GET", undefined, abort.signal).then(data => { setLogs(data); setError(""); }).catch(e => { if (!abort.signal.aborted) setError(e.message); }).finally(() => { if (!abort.signal.aborted) setLoading(false); }); return () => abort.abort(); }, [allowed, version]);
  function refresh() { setLoading(true); setVersion(value => value + 1); }
  function displayDate(value: string) {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}:\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/.exec(value);
    if (!match) return value;
    return `${match[3]}/${match[2]}/${match[1]} ${match[4]} (UTC${match[5] === "Z" ? "+00:00" : match[5]})`;
  }
  return <Page title="Activity Log">{!allowed ? <Notice>Log access is restricted to administrators and supervisors.</Notice> : <>
    {error && <Notice error>{error}</Notice>}
    <Records title="Activity Log" description="Latest 500 recorded changes. Times follow the server time zone." rows={logs} loading={loading} minWidth="750px" showSearch={false}
      titleActions={<Button size="sm" disabled={loading} onClick={refresh}>{loading ? "Loading..." : "Refresh"}</Button>}
      columns={[
        { key: "occurredAt", header: "Time (server)", align: "center", accessor: row => <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{displayDate(row.occurredAtServer)}</span> },
        { key: "action", header: "Activity", align: "center", accessor: row => { const action = ({ Added: "Added", Modified: "Updated", Deleted: "Deleted" } as Record<string, string>)[row.action] || row.action; const color = row.action === "Deleted" ? "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300" : row.action === "Added" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"; return <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${color}`}>{action}</span>; } },
        { key: "entity", header: "Data", align: "center", accessor: row => <span className="font-semibold">{row.entity.replace(/([a-z])([A-Z])/g, "$1 $2")}</span> },
        { key: "actor", header: "User", align: "center", accessor: row => <span className="font-medium">{row.actor || "-"}</span> },
        { key: "reference", header: "Reference", align: "center", accessor: row => <span className="break-words text-gray-600 dark:text-gray-400">{row.reference || "-"}</span> },
      ]} />
  </>}</Page>;
}
export function SupportPage() {
  return <Page title="User Guide"><ComponentCard title="Shift workflow"><ol className="list-decimal space-y-3 pl-5 text-sm leading-6"><li>Configuration: set up machines, products, ideal cycle times, shifts, breaks, and downtime types.</li><li>Planning: schedule production and planned stops for each shift.</li><li>Operator Workstation: select production, record the problem, downtime category and stop times, then finish production. Supervisors verify each stop.</li><li>Production Results: enter good output (OK) and rejects (NG), then submit for approval.</li><li>Approvals: review reports, approve them, or return them for correction. Completed reviews appear in History.</li></ol><Link className="text-sm font-medium text-brand-600 dark:text-brand-300" href="/planner">Open Planning →</Link></ComponentCard><ComponentCard title="Access permissions"><p className="text-sm leading-6 text-gray-500">Administrators and supervisors manage configuration, planning, verification, and approvals. Operators enter production and downtime and submit reports. </p></ComponentCard><ComponentCard title="Emergency stop & hardware integration"><Notice error>This application is not connected to PLCs or machine safety controls. In an emergency, use the physical emergency stop button and follow factory safety procedures.</Notice><p className="text-sm leading-6 text-gray-500">Production and downtime are recorded manually.</p></ComponentCard></Page>;
}
