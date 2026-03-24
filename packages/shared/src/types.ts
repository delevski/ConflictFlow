export type UserRole = 'user' | 'moderator' | 'admin';

export interface EventTypeDto {
  id: number;
  code: string;
  label: string;
  icon: string | null;
  color: string | null;
  metadata: Record<string, unknown>;
}

export interface EventDto {
  id: string;
  typeId: number;
  typeCode: string;
  title: string;
  description: string | null;
  occurredAt: string;
  source: string | null;
  externalId: string | null;
  /** ISO 3166-1 alpha-2 when set */
  countryCode: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  longitude: number;
  latitude: number;
}

export interface EventPathDto {
  id: string;
  eventId: string | null;
  altitudeM: number | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  coordinates: [number, number][];
}

export interface MapAnnotationDto {
  id: string;
  createdBy: string;
  style: Record<string, unknown>;
  createdAt: string;
  geometry: GeoJSON.Geometry;
}

export interface JwtPayload {
  sub: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

/** Daily rollup row for analytics API */
export interface DailyBucketRow {
  date: string;
  countryCode: string | null;
  typeCode: string;
  count: number;
}
