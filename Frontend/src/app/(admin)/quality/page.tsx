import ShiftPage from "@/oee/ShiftPages";
export default async function Page({ searchParams }: { searchParams: Promise<{ plan?: string; date?: string; machineId?: string; locationId?: string; status?: string; entry?: string }> }) {
  const params = await searchParams;
  return <ShiftPage mode="quality" initialPlan={params.plan || ""} initialDate={params.date || ""} initialMachine={params.machineId || ""} initialLocation={params.locationId || ""} initialStatus={params.status || ""} entryMode={params.entry === "1"} />;
}
