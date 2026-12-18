export async function readResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  try { return text ? JSON.parse(text) : null; }
  catch { return text; }
}

export function responseMessage(data: unknown, status: number): string {
  if (typeof data === "string" && data.trim() && !data.trimStart().startsWith("<")) return data;
  if (data && typeof data === "object") {
    const problem = data as Record<string, unknown>;
    if (problem.errors && typeof problem.errors === "object") {
      const errors = Object.values(problem.errors).flat().filter(value => typeof value === "string");
      if (errors.length) return errors.join(" ");
    }
    for (const key of ["detail", "message", "title"]) {
      if (typeof problem[key] === "string" && problem[key]) return problem[key];
    }
  }
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (status === 429) return "Too many requests. Please wait and try again.";
  if (status >= 500) return "The service is temporarily unavailable. Try again later.";
  return `Request failed (${status}).`;
}
