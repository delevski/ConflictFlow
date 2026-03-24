export const DEFAULT_BOUNDS: [number, number, number, number] = [
  25, 12, 65, 45,
];

export function apiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
}

export function socketBase(): string {
  return process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:3001";
}
