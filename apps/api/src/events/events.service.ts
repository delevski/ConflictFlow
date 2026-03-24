import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateEventInput,
  EventDto,
  EventPathDto,
  EventTypeDto,
  UpdateEventInput,
} from '@conflict-flow/shared';
import {
  createEventSchema,
  createPathSchema,
  ingestEventItemSchema,
  updateEventSchema,
} from '@conflict-flow/shared';
import type { IngestEventItemInput } from '@conflict-flow/shared';
import { DatabaseService } from '../database/database.service';

function rowToEvent(r: Record<string, unknown>): EventDto {
  return {
    id: String(r.id),
    typeId: Number(r.type_id),
    typeCode: String(r.type_code),
    title: String(r.title),
    description: r.description != null ? String(r.description) : null,
    occurredAt: new Date(r.occurred_at as string).toISOString(),
    source: r.source != null ? String(r.source) : null,
    externalId: r.external_id != null ? String(r.external_id) : null,
    countryCode: r.country_code != null ? String(r.country_code) : null,
    metadata: (r.metadata as Record<string, unknown>) ?? {},
    createdAt: new Date(r.created_at as string).toISOString(),
    longitude: Number(r.lon),
    latitude: Number(r.lat),
  };
}

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(private readonly db: DatabaseService) {}

  async listEventTypes(): Promise<EventTypeDto[]> {
    try {
      const { rows } = await this.db.pool.query(
        `SELECT id, code, label, icon, color, metadata FROM event_types ORDER BY id`,
      );
      return rows.map((row) => ({
        id: row.id as number,
        code: row.code as string,
        label: row.label as string,
        icon: (row.icon as string) ?? null,
        color: (row.color as string) ?? null,
        metadata: (row.metadata as Record<string, unknown>) ?? {},
      }));
    } catch (err) {
      this.logger.warn(
        `listEventTypes: database unavailable (${(err as Error).message})`,
      );
      return [];
    }
  }

  async findAll(params: {
    until?: string;
    typeCodes?: string[];
  }): Promise<{ events: EventDto[]; paths: EventPathDto[] }> {
    try {
      return await this.findAllFromDb(params);
    } catch (err) {
      this.logger.warn(
        `findAll: database unavailable (${(err as Error).message})`,
      );
      return { events: [], paths: [] };
    }
  }

  private async findAllFromDb(params: {
    until?: string;
    typeCodes?: string[];
  }): Promise<{ events: EventDto[]; paths: EventPathDto[] }> {
    const until = params.until ? new Date(params.until) : null;
    const types = params.typeCodes?.length ? params.typeCodes : null;
    const ev = await this.db.pool.query(
      `SELECT e.id, e.title, e.description, e.occurred_at, e.source, e.external_id,
              e.country_code, e.metadata, e.created_at, et.id AS type_id, et.code AS type_code,
              ST_X(e.geom::geometry) AS lon, ST_Y(e.geom::geometry) AS lat
       FROM events e
       JOIN event_types et ON e.type_id = et.id
       WHERE ($1::timestamptz IS NULL OR e.occurred_at <= $1::timestamptz)
         AND ($2::text[] IS NULL OR et.code = ANY($2))
       ORDER BY e.occurred_at DESC
       LIMIT 5000`,
      [until, types],
    );
    const eventIds = ev.rows.map((r) => r.id as string);
    let pr;
    if (eventIds.length) {
      pr = await this.db.pool.query(
        `SELECT id, event_id, altitude_m, metadata, created_at,
                ST_AsGeoJSON(geom)::json AS gj
         FROM event_paths
         WHERE event_id = ANY($1::uuid[])
         UNION ALL
         (SELECT id, event_id, altitude_m, metadata, created_at,
                 ST_AsGeoJSON(geom)::json AS gj
          FROM event_paths
          WHERE event_id IS NULL
          ORDER BY created_at DESC
          LIMIT 100)`,
        [eventIds],
      );
    } else {
      pr = await this.db.pool.query(
        `SELECT id, event_id, altitude_m, metadata, created_at,
                ST_AsGeoJSON(geom)::json AS gj
         FROM event_paths
         WHERE event_id IS NULL
         ORDER BY created_at DESC
         LIMIT 200`,
      );
    }
    const paths: EventPathDto[] = pr.rows.map((row) => {
      const gj = row.gj as { coordinates: [number, number][] };
      return {
        id: String(row.id),
        eventId: row.event_id != null ? String(row.event_id) : null,
        altitudeM: row.altitude_m != null ? Number(row.altitude_m) : null,
        metadata: (row.metadata as Record<string, unknown>) ?? {},
        createdAt: new Date(row.created_at as string).toISOString(),
        coordinates: gj.coordinates,
      };
    });
    return {
      events: ev.rows.map((r) => rowToEvent(r)),
      paths,
    };
  }

  async create(dto: CreateEventInput): Promise<EventDto> {
    const parsed = createEventSchema.safeParse(dto);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const d = parsed.data;
    const [lon, lat] = d.coordinates;
    this.assertInRegion(lon, lat);
    const typeRes = await this.db.pool.query(
      `SELECT id FROM event_types WHERE code = $1`,
      [d.typeCode],
    );
    if (!typeRes.rows[0]) {
      throw new BadRequestException(`Unknown type: ${d.typeCode}`);
    }
    const typeId = typeRes.rows[0].id as number;
    const ins = await this.db.pool.query(
      `INSERT INTO events (type_id, title, description, occurred_at, source, external_id, metadata, country_code, geom)
       VALUES ($1, $2, $3, $4::timestamptz, $5, $6, $7::jsonb, $8,
               ST_SetSRID(ST_MakePoint($9, $10), 4326)::geography)
       RETURNING id`,
      [
        typeId,
        d.title,
        d.description ?? null,
        d.occurredAt,
        d.source ?? null,
        d.externalId ?? null,
        JSON.stringify(d.metadata ?? {}),
        d.countryCode ?? null,
        lon,
        lat,
      ],
    );
    const id = ins.rows[0].id;
    return this.findOne(String(id));
  }

  async update(id: string, dto: UpdateEventInput): Promise<EventDto> {
    const parsed = updateEventSchema.safeParse(dto);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const d = parsed.data;
    const existing = await this.findOne(id);
    let typeId = existing.typeId;
    if (d.typeCode) {
      const typeRes = await this.db.pool.query(
        `SELECT id FROM event_types WHERE code = $1`,
        [d.typeCode],
      );
      if (!typeRes.rows[0]) {
        throw new BadRequestException(`Unknown type: ${d.typeCode}`);
      }
      typeId = typeRes.rows[0].id as number;
    }
    const lon = d.coordinates ? d.coordinates[0] : existing.longitude;
    const lat = d.coordinates ? d.coordinates[1] : existing.latitude;
    if (d.coordinates) this.assertInRegion(lon, lat);
    await this.db.pool.query(
      `UPDATE events SET
        type_id = $2,
        title = COALESCE($3, title),
        description = COALESCE($4, description),
        occurred_at = COALESCE($5::timestamptz, occurred_at),
        source = COALESCE($6, source),
        external_id = COALESCE($7, external_id),
        metadata = COALESCE($8::jsonb, metadata),
        country_code = COALESCE($9, country_code),
        geom = CASE WHEN $10::boolean THEN ST_SetSRID(ST_MakePoint($11, $12), 4326)::geography ELSE geom END
       WHERE id = $1::uuid`,
      [
        id,
        typeId,
        d.title ?? null,
        d.description ?? null,
        d.occurredAt ?? null,
        d.source ?? null,
        d.externalId ?? null,
        d.metadata != null ? JSON.stringify(d.metadata) : null,
        d.countryCode ?? null,
        Boolean(d.coordinates),
        lon,
        lat,
      ],
    );
    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    const r = await this.db.pool.query(`DELETE FROM events WHERE id = $1::uuid`, [
      id,
    ]);
    if (r.rowCount === 0) throw new NotFoundException();
  }

  async findOne(id: string): Promise<EventDto> {
    const { rows } = await this.db.pool.query(
      `SELECT e.id, e.title, e.description, e.occurred_at, e.source, e.external_id,
              e.country_code, e.metadata, e.created_at, et.id AS type_id, et.code AS type_code,
              ST_X(e.geom::geometry) AS lon, ST_Y(e.geom::geometry) AS lat
       FROM events e
       JOIN event_types et ON e.type_id = et.id
       WHERE e.id = $1::uuid`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException();
    return rowToEvent(rows[0]);
  }

  async createPath(
    body: unknown,
    userId: string,
  ): Promise<EventPathDto> {
    const parsed = createPathSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const d = parsed.data;
    for (const [lon, lat] of d.coordinates) this.assertInRegion(lon, lat);
    const wkt = `LINESTRING(${d.coordinates.map(([a, b]) => `${a} ${b}`).join(',')})`;
    const ins = await this.db.pool.query(
      `INSERT INTO event_paths (event_id, altitude_m, metadata, geom)
       VALUES ($1::uuid, $2, $3::jsonb, ST_SetSRID(ST_GeomFromText($4, 4326), 4326))
       RETURNING id, event_id, altitude_m, metadata, created_at, ST_AsGeoJSON(geom)::json AS gj`,
      [
        d.eventId ?? null,
        d.altitudeM ?? null,
        JSON.stringify({ ...d.metadata, createdBy: userId }),
        wkt,
      ],
    );
    const row = ins.rows[0];
    const gj = row.gj as { coordinates: [number, number][] };
    return {
      id: String(row.id),
      eventId: row.event_id != null ? String(row.event_id) : null,
      altitudeM: row.altitude_m != null ? Number(row.altitude_m) : null,
      metadata: (row.metadata as Record<string, unknown>) ?? {},
      createdAt: new Date(row.created_at as string).toISOString(),
      coordinates: gj.coordinates,
    };
  }

  /**
   * Upsert a single event from external ingest (source + external_id unique).
   */
  async upsertIngestEvent(
    dto: IngestEventItemInput,
  ): Promise<{ event: EventDto; isNew: boolean }> {
    const parsed = ingestEventItemSchema.safeParse(dto);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const d = parsed.data;
    const [lon, lat] = d.coordinates;
    this.assertInRegion(lon, lat);
    const typeRes = await this.db.pool.query(
      `SELECT id FROM event_types WHERE code = $1`,
      [d.typeCode],
    );
    if (!typeRes.rows[0]) {
      throw new BadRequestException(`Unknown type: ${d.typeCode}`);
    }
    const typeId = typeRes.rows[0].id as number;
    const title = d.title ?? d.externalId;
    const existed = await this.db.pool.query(
      `SELECT id FROM events WHERE source = $1 AND external_id = $2`,
      [d.source, d.externalId],
    );
    const isNew = existed.rows.length === 0;
    const meta = {
      ...(d.metadata ?? {}),
      ingestSource: d.source,
    };
    if (isNew) {
      const ins = await this.db.pool.query(
        `INSERT INTO events (type_id, title, description, occurred_at, source, external_id, metadata, country_code, geom)
         VALUES ($1, $2, $3, $4::timestamptz, $5, $6, $7::jsonb, $8,
                 ST_SetSRID(ST_MakePoint($9, $10), 4326)::geography)
         RETURNING id`,
        [
          typeId,
          title,
          d.description ?? null,
          d.occurredAt,
          d.source,
          d.externalId,
          JSON.stringify(meta),
          d.countryCode ?? null,
          lon,
          lat,
        ],
      );
      const id = ins.rows[0].id;
      return { event: await this.findOne(String(id)), isNew: true };
    }
    const id = String(existed.rows[0].id);
    await this.db.pool.query(
      `UPDATE events SET
        type_id = $1,
        title = $2,
        description = $3,
        occurred_at = $4::timestamptz,
        metadata = $5::jsonb,
        country_code = $6,
        geom = ST_SetSRID(ST_MakePoint($7, $8), 4326)::geography
       WHERE id = $9::uuid`,
      [
        typeId,
        title,
        d.description ?? null,
        d.occurredAt,
        JSON.stringify(meta),
        d.countryCode ?? null,
        lon,
        lat,
        id,
      ],
    );
    return { event: await this.findOne(id), isNew: false };
  }

  async replacePathsForEvent(
    eventId: string,
    coordinates: [number, number][],
    createdByLabel: string,
  ): Promise<EventPathDto> {
    for (const [lon, lat] of coordinates) this.assertInRegion(lon, lat);
    await this.db.pool.query(
      `DELETE FROM event_paths WHERE event_id = $1::uuid`,
      [eventId],
    );
    const wkt = `LINESTRING(${coordinates.map(([a, b]) => `${a} ${b}`).join(',')})`;
    const ins = await this.db.pool.query(
      `INSERT INTO event_paths (event_id, altitude_m, metadata, geom)
       VALUES ($1::uuid, $2, $3::jsonb, ST_SetSRID(ST_GeomFromText($4, 4326), 4326))
       RETURNING id, event_id, altitude_m, metadata, created_at, ST_AsGeoJSON(geom)::json AS gj`,
      [
        eventId,
        null,
        JSON.stringify({ createdBy: createdByLabel }),
        wkt,
      ],
    );
    const row = ins.rows[0];
    const gj = row.gj as { coordinates: [number, number][] };
    return {
      id: String(row.id),
      eventId: row.event_id != null ? String(row.event_id) : null,
      altitudeM: row.altitude_m != null ? Number(row.altitude_m) : null,
      metadata: (row.metadata as Record<string, unknown>) ?? {},
      createdAt: new Date(row.created_at as string).toISOString(),
      coordinates: gj.coordinates,
    };
  }

  private assertInRegion(lon: number, lat: number) {
    // Loose bbox: Eastern Med through Iran / Gulf (expand for maritime)
    const minLon = 25;
    const maxLon = 65;
    const minLat = 10;
    const maxLat = 45;
    if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) {
      throw new BadRequestException('Coordinates outside allowed region');
    }
  }
}
