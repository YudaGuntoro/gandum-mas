import { readResponseBody, responseMessage } from "./httpResponse";
import type { ApiResponse } from "./types";
import { clearAuthSession, redirectToSignIn } from "./auth";

const fallbackBaseUrl = "http://localhost:5241";

function normalizeBaseUrl(value?: string) {
  const raw = (value || fallbackBaseUrl).split(/\s+#/)[0].trim();
  return raw.replace(/\/+$/, "");
}

export function getApiBaseUrl() {
  return normalizeBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL);
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const isFormData =
    typeof FormData !== "undefined" && init.body instanceof FormData;

  if (!headers.has("Content-Type") && init.body && !isFormData) {
    headers.set("Content-Type", "application/json");
  }

  headers.set("X-Requested-With", "XMLHttpRequest");

  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });

  if (response.status === 401) {
    clearAuthSession();
    if (
      typeof window !== "undefined" &&
      !window.location.pathname.startsWith("/signin")
    ) {
      redirectToSignIn();
    }
  }

  const data = await readResponseBody(response);
  const payload = data as ApiResponse<T> | null;

  if (!response.ok || payload?.success === false) {
    throw new Error(
      responseMessage(data, response.status),
    );
  }

  return payload ? payload.data : (undefined as T);
}

export function apiGet<T>(path: string) {
  return apiRequest<T>(path);
}

export function apiPost<T>(path: string, body?: unknown) {
  return apiRequest<T>(path, {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
