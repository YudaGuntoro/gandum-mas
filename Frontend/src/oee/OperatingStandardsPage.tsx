"use client";

import { useEffect, useState } from "react";
import { Button, ComponentCard, Field, Notice, Page, permissions, request, useAction } from "./shared";

export default function OperatingStandardsPage() {
  const action = useAction();
  const allowed = permissions().manage;
  const [cleaning, setCleaning] = useState("");
  const [changeover, setChangeover] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    request<{ cleaningMinutes: number; changeoverMinutes: number }>("/workflow/standards")
      .then(standards => {
        if (active) {
          setCleaning(String(standards.cleaningMinutes));
          setChangeover(String(standards.changeoverMinutes));
        }
      })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load standards."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return <Page title="Operating standards">
    {action.notice}
    <ComponentCard title="Operating standards">
      {error && <Notice error>{error}</Notice>}
      <div className="grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Field label="Standard cleaning (minutes)" type="number" value={cleaning} onChange={setCleaning} disabled={!allowed || loading || !!error} />
        <Field label="Standard changeover (minutes)" type="number" value={changeover} onChange={setChangeover} disabled={!allowed || loading || !!error} />
        {allowed && <div><Button size="sm" className="h-11" disabled={action.busy || loading || !!error || !cleaning.trim() || !changeover.trim() || Number(cleaning) < 0 || Number(changeover) < 0} onClick={() => void action.run(() => request("/workflow/standards", "PUT", { cleaningMinutes: Number(cleaning), changeoverMinutes: Number(changeover) }))}>Save standards</Button></div>}
      </div>
      {!allowed && <Notice>You can view configuration. Changes require an administrator or supervisor.</Notice>}
    </ComponentCard>
  </Page>;
}
