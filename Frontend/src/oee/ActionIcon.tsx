"use client";

import Link from "next/link";
import { ArrowRightIcon, CheckCircleIcon, EyeIcon, PencilIcon, TimeIcon, TrashBinIcon } from "@/icons";

type Kind = "edit" | "view" | "verify" | "delete" | "move" | "time";
const icons = { edit: PencilIcon, view: EyeIcon, verify: CheckCircleIcon, delete: TrashBinIcon, move: ArrowRightIcon, time: TimeIcon };
const base = "inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-40";
const tone = (kind: Kind) => kind === "delete" ? "text-error-600 hover:bg-error-50 dark:text-error-400 dark:hover:bg-error-500/10" : "text-brand-600 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10";
export function ActionButton({ kind, label, onClick, disabled = false }: { kind: Kind; label: string; onClick: () => void; disabled?: boolean }) {
  const Icon = icons[kind];
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className={`${base} ${tone(kind)}`}><Icon aria-hidden="true" className="size-5 shrink-0" /></button>;
}
export function ActionLink({ kind, label, href }: { kind: Kind; label: string; href: string }) {
  const Icon = icons[kind];
  return <Link href={href} aria-label={label} title={label} className={`${base} ${tone(kind)}`}><Icon aria-hidden="true" className="size-5 shrink-0" /></Link>;
}
