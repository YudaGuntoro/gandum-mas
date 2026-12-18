export function safeNextPath(value: string | null): string {
  if (!value?.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u0020]/.test(value)) return "/";
  try {
    const base = "https://application.invalid";
    const target = new URL(value, base);
    if (target.origin !== base || target.pathname.startsWith("/signin")) return "/";
    return target.pathname + target.search + target.hash;
  } catch { return "/"; }
}
