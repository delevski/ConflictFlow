import { z } from 'zod';

const lonLat = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-90).max(90),
]);

export const pointGeoJsonSchema = z.object({
  type: z.literal('Point'),
  coordinates: lonLat,
});

export const lineStringGeoJsonSchema = z.object({
  type: z.literal('LineString'),
  coordinates: z.array(lonLat).min(2),
});

export const geoJsonGeometrySchema = z.union([
  pointGeoJsonSchema,
  lineStringGeoJsonSchema,
  z.object({
    type: z.literal('Polygon'),
    coordinates: z.array(z.array(lonLat)).min(1),
  }),
  z.object({
    type: z.literal('MultiPolygon'),
    coordinates: z.array(z.array(z.array(lonLat))).min(1),
  }),
  z.object({
    type: z.literal('MultiLineString'),
    coordinates: z.array(z.array(lonLat)).min(1),
  }),
]);

export const createEventSchema = z.object({
  typeCode: z.string().min(1),
  title: z.string().min(1).max(500),
  description: z.string().max(10000).optional(),
  occurredAt: z.string().datetime(),
  source: z.string().max(500).optional(),
  externalId: z.string().max(500).optional(),
  coordinates: lonLat,
  countryCode: z
    .string()
    .length(2)
    .regex(/^[A-Z]{2}$/)
    .optional(),
  metadata: z.record(z.unknown()).optional(),
});

export const updateEventSchema = createEventSchema.partial().extend({
  typeCode: z.string().min(1).optional(),
  coordinates: lonLat.optional(),
});

export const createPathSchema = z.object({
  eventId: z.string().uuid().optional(),
  coordinates: z.array(lonLat).min(2),
  altitudeM: z.number().optional(),
  metadata: z.record(z.unknown()).optional(),
});

export const createAnnotationSchema = z.object({
  geometry: geoJsonGeometrySchema,
  style: z.record(z.unknown()).optional(),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type CreatePathInput = z.infer<typeof createPathSchema>;
export type CreateAnnotationInput = z.infer<typeof createAnnotationSchema>;

export const ingestEventItemSchema = z.object({
  source: z.string().min(1).max(500),
  externalId: z.string().min(1).max(500),
  typeCode: z.string().min(1),
  title: z.string().min(1).max(500).optional(),
  description: z.string().max(10000).optional(),
  occurredAt: z.string().datetime(),
  coordinates: lonLat,
  countryCode: z
    .string()
    .length(2)
    .regex(/^[A-Z]{2}$/)
    .optional(),
  pathCoordinates: z.array(lonLat).min(2).optional(),
  metadata: z.record(z.unknown()).optional(),
});

export const ingestEventsBatchSchema = z.object({
  events: z.array(ingestEventItemSchema).min(1).max(500),
});

export type IngestEventItemInput = z.infer<typeof ingestEventItemSchema>;
export type IngestEventsBatchInput = z.infer<typeof ingestEventsBatchSchema>;
