import { redirect } from "next/navigation";

export default async function Page({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan } = await searchParams;
  redirect(`/reports/production-summary${plan ? `?${new URLSearchParams({ plan })}` : ""}`);
}
