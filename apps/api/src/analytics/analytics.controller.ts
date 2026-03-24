import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { DailyBucketRow } from '@conflict-flow/shared';
import { AnalyticsService } from './analytics.service';

function toCsv(rows: DailyBucketRow[]): string {
  const header = 'date,country_code,type_code,count';
  const lines = rows.map(
    (r) =>
      `${r.date},${r.countryCode ?? ''},${r.typeCode},${r.count}`,
  );
  return [header, ...lines].join('\n');
}

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('events/daily')
  async daily(
    @Res({ passthrough: true }) res: Response,
    @Query('from') fromIso: string,
    @Query('to') toIso: string,
    @Query('country') country?: string,
    @Query('type') type?: string,
    @Query('format') format?: string,
  ): Promise<DailyBucketRow[] | void> {
    if (!fromIso || !toIso) {
      return [];
    }
    const rows = await this.analytics.dailyBuckets({
      from: fromIso,
      to: toIso,
      countryCode: country,
      typeCode: type,
    });
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.send(toCsv(rows));
      return;
    }
    return rows;
  }
}
