import type {
  DailyBucketRow,
  EventDto,
  EventPathDto,
  EventTypeDto,
  MapAnnotationDto,
} from "@conflict-flow/shared";
import { apiBase } from "./config";

const TOKEN_KEY = "conflictflow_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function fetchJson<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  const t = getToken();
  if (t) headers.set("Authorization", `Bearer ${t}`);
  const res = await fetch(`${apiBase()}${path}`, { ...init, headers });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || res.statusText);
  }
  return res.json() as Promise<T>;
}

export async function fetchEventTypes(): Promise<EventTypeDto[]> {
  return fetchJson("/event-types");
}

export async function fetchEvents(untilIso: string, typeCodes?: string[]) {
  const u = new URLSearchParams();
  u.set("until", untilIso);
  if (typeCodes?.length) u.set("type", typeCodes.join(","));
  return fetchJson<{ events: EventDto[]; paths: EventPathDto[] }>(
    `/events?${u.toString()}`,
  );
}

export async function fetchAnnotations(): Promise<MapAnnotationDto[]> {
  return fetchJson("/annotations");
}

export async function loginAdmin(adminSecret: string) {
  return fetchJson<{ accessToken: string; role: string }>("/auth/token", {
    method: "POST",
    body: JSON.stringify({ adminSecret }),
  });
}

export async function createEvent(body: Record<string, unknown>) {
  return fetchJson<EventDto>("/events", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function createPath(body: Record<string, unknown>) {
  return fetchJson<EventPathDto>("/paths", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function createAnnotation(body: Record<string, unknown>) {
  return fetchJson<MapAnnotationDto>("/annotations", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export type { DailyBucketRow };

export async function fetchAnalyticsDaily(params: {
  from: string;
  to: string;
  country?: string;
  type?: string;
}): Promise<DailyBucketRow[]> {
  const u = new URLSearchParams();
  u.set("from", params.from);
  u.set("to", params.to);
  if (params.country) u.set("country", params.country);
  if (params.type) u.set("type", params.type);
  return fetchJson(`/analytics/events/daily?${u.toString()}`);
}

export async function fetchAnalyticsDailyCsv(params: {
  from: string;
  to: string;
  country?: string;
  type?: string;
}): Promise<string> {
  const u = new URLSearchParams();
  u.set("from", params.from);
  u.set("to", params.to);
  if (params.country) u.set("country", params.country);
  if (params.type) u.set("type", params.type);
  u.set("format", "csv");
  const headers = new Headers();
  headers.set("Content-Type", "application/json");
  const t = getToken();
  if (t) headers.set("Authorization", `Bearer ${t}`);
  const res = await fetch(`${apiBase()}/analytics/events/daily?${u.toString()}`, {
    headers,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || res.statusText);
  }
  return res.text();
}
