import Image from "next/image";

type Props = { compact?: boolean; inverted?: boolean; size?: "default" | "large"; showTitle?: boolean; sidebar?: boolean };

export default function GandumBrand({ compact = false, inverted = false, size = "default", showTitle = true, sidebar = false }: Props) {
  return (
    <div className="flex items-center gap-3">
      <Image src="/images/gandum-mas-logo.png" alt="Logo Gandum Mas Kencana" width={180} height={88}
        className={size === "large" ? "h-16 w-32 shrink-0 object-contain" : !showTitle ? "h-11 w-11 shrink-0 object-contain" : sidebar ? "h-12 w-16 shrink-0 object-contain" : "h-11 w-20 shrink-0 object-contain"} priority />
      {showTitle && <div className={`min-w-0 ${inverted ? "text-white" : "text-gray-900 dark:text-white"}`}>
        <div className={sidebar ? "whitespace-nowrap text-sm font-bold leading-5 tracking-tight" : "font-bold"}>Gandum Mas Kencana</div>
        <div className={`${compact ? "text-[10px]" : "text-xs"} ${sidebar ? "mt-0.5 whitespace-nowrap leading-4" : "leading-tight"} opacity-70`}>Overall Equipment Effectiveness</div>
      </div>}
    </div>
  );
}
