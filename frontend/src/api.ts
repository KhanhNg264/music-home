export type Account = {
  id: number;
  username: string;
  role: "admin" | "member";
};

export const sessionExpiredEvent = "music-home:session-expired";

export async function apiFetch(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  const method = options.method?.toUpperCase() ?? "GET";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("X-Music-Home-Request", "1");
  }
  const response = await fetch(path, { ...options, headers, credentials: "same-origin" });
  if (response.status === 401 && !path.startsWith("/api/auth/")) {
    window.dispatchEvent(new Event(sessionExpiredEvent));
  }
  return response;
}

export async function apiError(response: Response, fallback: string) {
  const problem: { detail?: unknown } | null = await response.json().catch(() => null);
  return typeof problem?.detail === "string" ? problem.detail : fallback;
}
