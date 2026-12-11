import ProductionSummaryPage from "@/oee/ProductionSummaryPage";

export default async function Page({ searchParams }: { searchParams: Promise<{ plan?: string; from?: string; to?: string; machineId?: string; shiftId?: string; productId?: string; status?: string }> }) {
  const { plan = "", ...initialFilters } = await searchParams;
  return <ProductionSummaryPage key={JSON.stringify({ plan, ...initialFilters })} initialPlan={plan} initialFilters={initialFilters} />;
}
