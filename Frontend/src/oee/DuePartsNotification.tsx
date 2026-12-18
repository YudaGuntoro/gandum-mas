"use client";
import { useEffect, useRef } from "react";
import { useToast } from "@/context/ToastContext";
import { localDate, request } from "./shared";

type Part = { id: number; name: string; replacementDate: string };
export default function DuePartsNotification({ machineId }: { machineId: number }) {
  const toast = useToast(); const lastNotice = useRef<string | null>(null); const lastError = useRef("");
  useEffect(() => {
    const abort = new AbortController(); let pending = false;
    async function check() {
      if (pending) return; pending = true;
      try {
        const parts = await request<Part[]>(`/machine-parts/${machineId}`, "GET", undefined, abort.signal);
        if (abort.signal.aborted) return;
        lastError.current = "";
        const due = parts.filter(part => part.replacementDate <= localDate()).sort((a,b) => a.id - b.id);
        const signature = due.map(part => `${part.id}:${part.replacementDate}`).join("|");
        if (signature && signature !== lastNotice.current) {
          const names = due.slice(0, 3).map(part => `${part.name} (${part.replacementDate})`).join(", ");
          toast.warning({ title: "Part replacement due", message: `${names}${due.length > 3 ? ` and ${due.length - 3} more` : ""}. Please notify maintenance.`, duration: 12000 });
        }
        lastNotice.current = signature;
      } catch (error) {
        if (!abort.signal.aborted) { const message = error instanceof Error ? error.message : "Unable to check part replacement dates."; if (lastError.current !== message) toast.error({ title: "Unable to check parts", message }); lastError.current = message; }
      } finally { pending = false; }
    }
    void check(); const timer = window.setInterval(check, 60000); window.addEventListener("focus", check);
    return () => { abort.abort(); window.clearInterval(timer); window.removeEventListener("focus", check); };
  }, [machineId, toast]);
  return null;
}
