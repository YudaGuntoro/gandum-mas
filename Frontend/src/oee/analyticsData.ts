import type { Downtime, Master, Row } from "./shared";

export type DailyAnalytics = { date: string; plans: number; availability: number | null; performance: number | null; quality: number | null; oee: number | null; mixedUnits: boolean };
export function dailyAnalytics(rows: Row[]): DailyAnalytics[] {
  const groups = new Map<string, { plans: number; planned: number; downtime: number; ideal: number; total: number; good: number; units: Set<string> }>();
  for (const row of rows) {
    if (row.plan.schedule?.offProduction) continue;
    const date = row.plan.date.slice(0, 10);
    const item = groups.get(date) ?? { plans: 0, planned: 0, downtime: 0, ideal: 0, total: 0, good: 0, units: new Set<string>() };
    item.plans++; item.planned += row.plan.plannedMinutes; item.downtime += row.downtimeMinutes;
    item.ideal += row.plan.idealCycleSeconds * row.plan.totalCount; item.total += row.plan.totalCount; item.good += row.plan.goodCount; item.units.add(row.plan.unit);
    groups.set(date, item);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([date, item]) => {
    const run = item.planned - item.downtime;
    const availability = item.planned > 0 && run >= 0 ? run / item.planned : null;
    const performance = run > 0 ? item.ideal / 60 / run : null;
    const mixedUnits = item.units.size > 1;
    const quality = !mixedUnits && item.total > 0 ? item.good / item.total : null;
    return { date, plans: item.plans, availability, performance, quality, oee: availability !== null && performance !== null && quality !== null ? availability * performance * quality : null, mixedUnits };
  });
}
export function downtimePareto(events: Downtime[], types: Master[]) {
  const byType = new Map<number, { id: number; name: string; minutes: number; count: number }>();
  for (const event of events) {
    const type = types.find(item => item.id === event.downtimeTypeId);
    if (!event.verified || !type?.countsForOee) continue;
    const item = byType.get(type.id) ?? { id: type.id, name: type.name, minutes: 0, count: 0 };
    item.minutes += event.durationMinutes; item.count++; byType.set(type.id, item);
  }
  const rows = [...byType.values()].sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
  const total = rows.reduce((sum, item) => sum + item.minutes, 0); let running = 0;
  return rows.map(item => { running += item.minutes; return { ...item, cumulative: total ? running / total * 100 : 0 }; });
}
