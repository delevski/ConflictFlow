import { Injectable, Logger } from '@nestjs/common';
import type { DailyBucketRow } from '@conflict-flow/shared';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private readonly db: DatabaseService) {}

  async dailyBuckets(params: {
    from: string;
    to: string;
    countryCode?: string;
    typeCode?: string;
  }): Promise<DailyBucketRow[]> {
    try {
      const { rows } = await this.db.pool.query(
        `SELECT
          to_char((e.occurred_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS date,
          e.country_code,
          et.code AS type_code,
          COUNT(*)::int AS count
         FROM events e
         JOIN event_types et ON e.type_id = et.id
         WHERE e.occurred_at >= $1::timestamptz AND e.occurred_at <= $2::timestamptz
           AND ($3::text IS NULL OR e.country_code = $3)
           AND ($4::text IS NULL OR et.code = $4)
         GROUP BY 1, 2, 3
         ORDER BY 1 DESC, 2 NULLS LAST, 3`,
        [
          params.from,
          params.to,
          params.countryCode ?? null,
          params.typeCode ?? null,
        ],
      );
      return rows.map((r) => ({
        date: String(r.date),
        countryCode: r.country_code != null ? String(r.country_code) : null,
        typeCode: String(r.type_code),
        count: Number(r.count),
      }));
    } catch (err) {
      this.logger.warn(
        `dailyBuckets: database unavailable (${(err as Error).message})`,
      );
      return [];
    }
  }
}
