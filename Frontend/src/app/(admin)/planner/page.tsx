import PlannerPage from "@/oee/PlannerPage";
import { redirect } from "next/navigation";
export default async function Page({ searchParams }: { searchParams: Promise<{ add?: string; date?: string }> }) {
  const params = await searchParams;
  const date = typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : undefined;
  if (params.add === "1") redirect(`/planner/form${date ? `?date=${date}` : ""}`);
  return <PlannerPage />;
}
