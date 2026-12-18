import ApprovalPage from "@/oee/ApprovalPage";
export default async function Page({ searchParams }: { searchParams: Promise<{ plan?: string; tab?: string; date?: string; locationId?: string; machineId?: string }> }) {
  const params = await searchParams;
  return <ApprovalPage key={JSON.stringify(params)} initialPlan={params.plan || ""} initialHistory={params.tab === "history"} initialDate={params.date || ""} initialMachine={params.machineId || ""} initialLocation={params.locationId || ""} />;
}
