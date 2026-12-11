import ApprovalPage from "@/oee/ApprovalPage";
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; date?: string; machineId?: string }> }) {
  const params = await searchParams;
  return <ApprovalPage initialHistory={params.tab === "history"} initialDate={params.date || ""} initialMachine={params.machineId || ""} />;
}
