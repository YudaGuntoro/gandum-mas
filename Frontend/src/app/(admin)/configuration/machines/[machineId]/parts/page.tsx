import MachinePartsLoader from "@/oee/MachinePartsLoader";
export default async function Page({ params }: { params: Promise<{ machineId: string }> }) {
  const { machineId } = await params;
  const id = /^\d+$/.test(machineId) ? Number(machineId) : 0;
  return <MachinePartsLoader machineId={id} />;
}
