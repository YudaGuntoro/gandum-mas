import type { LoginResponse, UserResponse } from "./types";

const userKey = "gm_user";
const expiresKey = "gm_expires_at";

export function saveAuthSession(response: LoginResponse) {
  // Remove legacy tokens left by older releases.
  window.localStorage.removeItem("pcms_access_token");
  window.localStorage.setItem(userKey, JSON.stringify(response.user));
  window.localStorage.setItem(expiresKey, response.expires_at);
}
export function clearAuthSession() {
  if (typeof window === "undefined") return;
  for (const key of [
    userKey,
    expiresKey,
    "pcms_access_token",
    "pcms_user",
    "pcms_expires_at",
  ])
    window.localStorage.removeItem(key);
}
export function getStoredUser(): UserResponse | null {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(
      window.localStorage.getItem(userKey) || "null",
    ) as UserResponse | null;
  } catch {
    return null;
  }
}
export function hasValidAuthSession() {
  if (typeof window === "undefined") return false;
  const expires = Date.parse(window.localStorage.getItem(expiresKey) || "");
  if (!getStoredUser() || !Number.isFinite(expires) || expires <= Date.now()) {
    clearAuthSession();
    return false;
  }
  return true;
}
export function redirectToSignIn() {
  if (typeof window !== "undefined")
    window.location.replace(new URL(`/signin?next=${encodeURIComponent(window.location.pathname + window.location.search)}`, window.location.origin).href);
}
