"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import MachineParts from "./MachineParts";
import { Notice, Page, permissions, request, type Masters } from "./shared";

export default function MachinePartsLoader({ machineId }: { machineId: number }) {
  const [state, setState] = useState<{ masters: Masters | null; error: string } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    request<Masters>("/masters", "GET", undefined, abort.signal).then(masters => setState({ masters, error: "" })).catch(error => { if (!abort.signal.aborted) setState({ masters: null, error: error instanceof Error ? error.message : "Unable to load machine." }); });
    return () => abort.abort();
  }, []);
  if (!state) return <Page title="Machine assets / parts"><p>Loading machine...</p></Page>;
  const machine = state.masters?.machines.find(item => item.id === machineId);
  if (!machine) return <Page title="Machine assets / parts"><Notice error>{state.error || "Machine not found."}</Notice><Link href="/configuration" className="text-brand-600 hover:underline">Back to Machine master</Link></Page>;
  const location = state.masters?.locations.find(item => item.id === machine.locationId)?.name;
  return <MachineParts machineId={machine.id} machineName={machine.name} locationName={location} manage={permissions().manage} />;
}
