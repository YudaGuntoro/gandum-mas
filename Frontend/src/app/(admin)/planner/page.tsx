import PlannerPage from "@/oee/PlannerPage";
export default async function Page({ searchParams }: { searchParams: Promise<{ add?: string; date?: string }> }) {
  const params = await searchParams;
  const date = typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : undefined;
  return <PlannerPage initialOpen={params.add === "1"} initialDate={date} />;
}
