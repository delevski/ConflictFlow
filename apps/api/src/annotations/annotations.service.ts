import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { MapAnnotationDto } from '@conflict-flow/shared';
import { createAnnotationSchema } from '@conflict-flow/shared';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class AnnotationsService {
  private readonly logger = new Logger(AnnotationsService.name);

  constructor(private readonly db: DatabaseService) {}

  async findAll(): Promise<MapAnnotationDto[]> {
    try {
      const { rows } = await this.db.pool.query(
        `SELECT id, created_by, style, created_at, ST_AsGeoJSON(geom)::json AS gj
         FROM map_annotations
         ORDER BY created_at DESC
         LIMIT 2000`,
      );
      return rows.map((row) => ({
        id: String(row.id),
        createdBy: String(row.created_by),
        style: (row.style as Record<string, unknown>) ?? {},
        createdAt: new Date(row.created_at as string).toISOString(),
        geometry: row.gj as MapAnnotationDto['geometry'],
      }));
    } catch (err) {
      this.logger.warn(
        `findAll: database unavailable (${(err as Error).message})`,
      );
      return [];
    }
  }

  async create(
    body: unknown,
    userId: string,
  ): Promise<MapAnnotationDto> {
    const parsed = createAnnotationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const geomJson = JSON.stringify(parsed.data.geometry);
    const ins = await this.db.pool.query(
      `INSERT INTO map_annotations (created_by, style, geom)
       VALUES ($1, $2::jsonb, ST_SetSRID(ST_GeomFromGeoJSON($3::text), 4326))
       RETURNING id, created_by, style, created_at, ST_AsGeoJSON(geom)::json AS gj`,
      [userId, JSON.stringify(parsed.data.style ?? {}), geomJson],
    );
    const row = ins.rows[0];
    return {
      id: String(row.id),
      createdBy: String(row.created_by),
      style: (row.style as Record<string, unknown>) ?? {},
      createdAt: new Date(row.created_at as string).toISOString(),
      geometry: row.gj as MapAnnotationDto['geometry'],
    };
  }
}
