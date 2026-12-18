import PlannerFormLoader from "@/oee/PlannerFormLoader";
export default async function Page({ searchParams }: { searchParams: Promise<{ edit?: string; date?: string }> }) {
  const params = await searchParams;
  const date = typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : undefined;
  const edit = typeof params.edit === "string" && /^\d+$/.test(params.edit) ? Number(params.edit) : undefined;
  return <PlannerFormLoader date={date} edit={edit} />;
}
