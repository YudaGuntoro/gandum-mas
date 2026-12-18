import ConfigurationPage from "@/oee/ConfigurationPage";
export default async function Page({ searchParams }: { searchParams: Promise<{ locationId?: string }> }) {
  const params = await searchParams;
  return <ConfigurationPage initialLocationId={params.locationId || ""} />;
}
