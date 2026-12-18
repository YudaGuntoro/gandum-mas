"use client";
import Link from "next/link";
import PlannerPage from "./PlannerPage";
import { Page, Notice, useReport } from "./shared";

export default function PlannerFormLoader({ date, edit }: { date?: string; edit?: number }) {
  if (!edit) return <PlannerPage form initialDate={date} />;
  return <EditLoader date={date} edit={edit} />;
}
function EditLoader({ date, edit }: { date?: string; edit: number }) {
  const report = useReport(date ? { from: date, to: date } : {});
  if (report.loading) return <Page title="Edit shift plan"><p>Loading plan...</p></Page>;
  const row = report.rows.find(item => item.plan.id === edit);
  if (!row) return <Page title="Edit shift plan"><Notice error>{report.error || "Production plan not found."}</Notice><Link href="/planner">Back to Production Schedule</Link></Page>;
  return <PlannerPage form initialRow={row} />;
}
