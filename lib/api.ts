/** Local dev API — must match `backend/.env` PORT (5001 avoids macOS AirPlay on :5000). */
export const LOCAL_API_BASE_URL = "http://localhost:5001";
export const PROD_API_BASE_URL = "https://api.vedutech.com";
/** Test copy of the CRM (separate database). Used by builds of the `staging` branch and staging web addresses. */
export const STAGING_API_BASE_URL = "https://api-staging.168-144-154-192.sslip.io";

export function isStagingSite(): boolean {
  if (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF === "staging") return true;
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h.startsWith("staging-") || h.includes("-git-staging-");
}

function isBrowserDevProxy(): boolean {
  if (typeof window === "undefined") return false;
  if (process.env.NODE_ENV === "production") return false;
  const h = window.location.hostname;
  return h === "localhost" || h === "127.0.0.1";
}

function normalizeClientApiBase(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "");
  const raw =
    fromEnv ||
    (isStagingSite()
      ? STAGING_API_BASE_URL
      : process.env.NODE_ENV === "production"
        ? PROD_API_BASE_URL
        : LOCAL_API_BASE_URL);

  try {
    const u = new URL(raw);
    const port = u.port || (u.protocol === "https:" ? "443" : "80");
    const isLocalHost = u.hostname === "localhost" || u.hostname === "127.0.0.1";

    if (process.env.NODE_ENV === "production" && isLocalHost) {
      return PROD_API_BASE_URL;
    }

    if (isLocalHost && port === "5000") {
      return LOCAL_API_BASE_URL;
    }
  } catch {
    if (
      process.env.NODE_ENV === "production" &&
      (raw.includes("localhost") || raw.includes("127.0.0.1"))
    ) {
      return PROD_API_BASE_URL;
    }
    if (raw.includes("localhost:5000") || raw.includes("127.0.0.1:5000")) {
      return LOCAL_API_BASE_URL;
    }
  }
  return raw;
}

function resolveApiBaseExport(): string {
  if (typeof window !== "undefined" && isBrowserDevProxy()) {
    return "";
  }
  return stripAirPlayPort(normalizeClientApiBase().replace(/\/$/, ""));
}

export const API_BASE_URL = resolveApiBaseExport();

export function apiUrl(path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  const full = p.startsWith("/api") ? p : `/api${p}`;
  if (typeof window !== "undefined" && isBrowserDevProxy()) {
    return full;
  }
  const base = stripAirPlayPort(normalizeClientApiBase().replace(/\/$/, ""));
  return `${base}${full}`;
}

function stripAirPlayPort(url: string): string {
  return url
    .replace(/^http:\/\/localhost:5000(?=\/|$)/, LOCAL_API_BASE_URL)
    .replace(/^http:\/\/127\.0\.0\.1:5000(?=\/|$)/, LOCAL_API_BASE_URL)
    .replace(/localhost:5000/g, "localhost:5001")
    .replace(/127\.0\.0\.1:5000/g, "127.0.0.1:5001");
}

function uploadsApiOrigin(): string {
  if (isBrowserDevProxy()) return "";
  const base = API_BASE_URL.replace(/\/$/, "");
  if (
    base.includes(":5000") &&
    (base.includes("localhost") || base.includes("127.0.0.1"))
  ) {
    return LOCAL_API_BASE_URL;
  }
  return base;
}

export function apiFetchUrl(path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  const apiPath = p.startsWith("/api") ? p : `/api${p}`;

  if (isBrowserDevProxy()) {
    return apiPath;
  }

  const base = normalizeClientApiBase().replace(/\/$/, "");
  return stripAirPlayPort(`${base}${apiPath}`);
}

export function resolveUploadUrl(url: string | null | undefined): string {
  if (url == null || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return trimmed;
  }
  if (trimmed.startsWith("uploads/")) {
    const origin = uploadsApiOrigin();
    return origin ? stripAirPlayPort(`${origin}/${trimmed}`) : `/${trimmed}`;
  }
  if (trimmed.startsWith("/uploads/")) {
    const origin = uploadsApiOrigin();
    return origin ? stripAirPlayPort(`${origin}${trimmed}`) : trimmed;
  }
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const u = new URL(trimmed);
      if (u.pathname.startsWith("/uploads/")) {
        const port = u.port || (u.protocol === "https:" ? "443" : "80");
        const isBadLocal5000 =
          (u.hostname === "localhost" || u.hostname === "127.0.0.1") &&
          port === "5000";
        if (isBadLocal5000 || isBrowserDevProxy()) {
          return `${u.pathname}${u.search}${u.hash}`;
        }
        return stripAirPlayPort(
          `${uploadsApiOrigin()}${u.pathname}${u.search}${u.hash}`
        );
      }
    } catch {
      return stripAirPlayPort(trimmed);
    }
    return stripAirPlayPort(trimmed);
  }
  if (/^po-\d+-\d+\.[a-z0-9]+$/i.test(trimmed)) {
    const origin = uploadsApiOrigin();
    const path = `/uploads/po/${trimmed}`;
    return origin ? stripAirPlayPort(`${origin}${path}`) : path;
  }
  return stripAirPlayPort(trimmed);
}

export function poFileApiUrl(poPathOrUrl: string | null | undefined): string | null {
  if (poPathOrUrl == null || typeof poPathOrUrl !== "string") return null;
  const trimmed = poPathOrUrl.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return null;
  }
  let filename = "";
  const slashUploads = /\/uploads\/po\/([^?#]+)/i.exec(trimmed);
  if (slashUploads) {
    filename = slashUploads[1];
  } else if (trimmed.startsWith("/uploads/po/")) {
    filename = trimmed.slice("/uploads/po/".length).split("?")[0];
  } else if (/^uploads\/po\//i.test(trimmed)) {
    filename = trimmed.replace(/^uploads\/po\//i, "").split("?")[0];
  } else if (/^po-\d+-\d+\.[a-z0-9]+$/i.test(trimmed)) {
    filename = trimmed.split("?")[0];
  } else {
    return null;
  }
  if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
  const pathParam = `po/${filename}`;
  if (isBrowserDevProxy()) {
    return `/api/dc/po-file?path=${encodeURIComponent(pathParam)}`;
  }
  return apiUrl(`/api/dc/po-file?path=${encodeURIComponent(pathParam)}`);
}

/**
 * V1.2: uploaded files are private. API responses carry short-lived signed links
 * (/uploads/...?exp=..&sig=..); when the link we hold has expired (page open for a long
 * time) or was never signed, ask the API for a fresh one (it checks access to the record).
 */
export async function freshUploadUrl(url: string | null | undefined): Promise<string> {
  const resolved = resolveUploadUrl(url)
  if (!resolved || resolved.startsWith("data:") || resolved.startsWith("blob:") || !resolved.includes("/uploads/")) {
    return resolved
  }
  const exp = Number((/[?&]exp=(\d+)/.exec(resolved) || [])[1] || 0)
  if (exp && exp * 1000 > Date.now() + 30_000) return resolved
  try {
    const data = await apiRequest<{ url: string }>(`/files/sign?path=${encodeURIComponent(String(url))}`)
    return data?.url ? resolveUploadUrl(data.url) : resolved
  } catch {
    return resolved
  }
}

/** Open an uploaded file in a new tab with a link that is still valid. */
export function openUploadUrl(url: string | null | undefined): void {
  if (typeof window === "undefined") return
  // Open the tab now (inside the click) so pop-up blockers allow it, then point it at the file.
  const win = window.open("about:blank", "_blank")
  void freshUploadUrl(url).then((href) => {
    if (!href) {
      win?.close()
      return
    }
    if (win) win.location.href = href
    else window.open(href, "_blank")
  })
}

/**
 * AUTH-01 (one active session): the server answers 401 SESSION_REVOKED when this account signed in on another
 * device (or the password / device was reset), and 401 ACCOUNT_INACTIVE for a deactivated account. Sign this
 * browser out and go to the login page, with the same wording as the app.
 */
const SESSION_END_CODES = ["SESSION_REVOKED", "ACCOUNT_INACTIVE"]
let sessionEndShown = false
export function handleSessionEnded(code: string | undefined, message?: string): boolean {
  if (typeof window === "undefined" || !code || !SESSION_END_CODES.includes(code)) return false
  if (sessionEndShown) return true
  sessionEndShown = true
  try {
    localStorage.removeItem("authToken")
    localStorage.removeItem("authUser")
  } catch (_) {}
  const text =
    code === "SESSION_REVOKED"
      ? message || "You were signed out because your account signed in on another device. Log in again."
      : message || "Your account is inactive. Contact HR or Admin."
  try {
    window.alert(text)
  } catch (_) {}
  window.location.href = "/auth/login"
  return true
}

// Pages that call fetch() directly (not apiRequest) get the same handling.
if (typeof window !== "undefined" && !(window as any).__sessionEndFetchPatched) {
  ;(window as any).__sessionEndFetchPatched = true
  const originalFetch = window.fetch.bind(window)
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const res = await originalFetch(...args)
    if (res.status === 401) {
      res
        .clone()
        .json()
        .then((data: any) => handleSessionEnded(data?.code, data?.message))
        .catch(() => {})
    }
    return res
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("authToken") : null;

  const headers: HeadersInit = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (token) {
    (headers as Record<string, string>)["Authorization"] = `Bearer ${token}`;
  }

  const url = apiFetchUrl(path);

  try {
    const res = await fetch(url, {
      ...options,
      headers,
      cache: "no-store",
    });

    if (!res.ok) {
      let message = "Request failed";
      let details = null;
      try {
        const data = await res.json();
        if (res.status === 401) handleSessionEnded(data?.code, data?.message);
        message = data?.error || data?.message || message;
        details = data?.details || null;
        if (Array.isArray(data?.shortages)) {
          details = data.shortages;
        }
      } catch (_) {}

      const errorMessage = details && !Array.isArray(details) ? `${message}\n\n${details}` : message;
      const error = new Error(errorMessage);
      (error as any).status = res.status;
      (error as any).details = details;
      if (Array.isArray(details)) (error as any).shortages = details;
      throw error;
    }

    return (await res.json()) as T;
  } catch (error: any) {
    if (error instanceof TypeError && error.message.includes("fetch")) {
      throw new Error(
        `Cannot connect to backend (${url}). Run: cd backend && npm run dev (port 5001), then from CRM root: rm -rf .next && npm run dev`
      );
    }
    throw error;
  }
}
