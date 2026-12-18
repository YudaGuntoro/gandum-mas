import OperatorWorkstationPage from "@/oee/OperatorWorkstationPage";
export default async function Page({ searchParams }: { searchParams: Promise<{ plan?: string; date?: string; machineId?: string; locationId?: string; shiftId?: string; status?: string }> }) {
  const params = await searchParams;
  return <OperatorWorkstationPage key={JSON.stringify(params)} initialPlan={params.plan || ""} initialDate={params.date || ""} initialMachine={params.machineId || ""} initialLocation={params.locationId || ""} initialShift={params.shiftId || ""} initialStatus={params.status || ""} />;
}
