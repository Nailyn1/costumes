import { BadRequestException, Injectable } from '@nestjs/common';
import type { IssueSheetResponseDto } from '@costumes/shared';
import { CostumePhotosService } from '../../costume-photos/costume-photos.service';
import { buildIssueSheet } from './issue-sheet';
import { IssueSheetRepository } from './issue-sheet.repository';

export const ISSUE_SHEET_MAX_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class IssueSheetService {
  constructor(
    private readonly repository: IssueSheetRepository,
    private readonly photos: CostumePhotosService,
  ) {}

  /**
   * Список «Сборка на выдачу» за период (даты включительно).
   * Время хранится как UTC «как есть», поэтому границы берутся в UTC.
   */
  async build(
    startDate: string,
    endDate: string,
    now: Date = new Date(),
  ): Promise<IssueSheetResponseDto> {
    const from = new Date(`${startDate}T00:00:00.000Z`);
    const to = new Date(`${endDate}T23:59:59.999Z`);

    if (to < from) {
      throw new BadRequestException(
        'Дата окончания не может быть раньше даты начала',
      );
    }
    const days = Math.floor((to.getTime() - from.getTime()) / DAY_MS) + 1;
    if (days > ISSUE_SHEET_MAX_DAYS) {
      throw new BadRequestException(
        `Период не может быть длиннее ${ISSUE_SHEET_MAX_DAYS} дней`,
      );
    }

    const visits = await this.repository.findReservedVisits(from, to);
    const costumeIds = [
      ...new Set(
        visits.flatMap((visit) => visit.orders.map((order) => order.costumeId)),
      ),
    ];
    const [holders, photoSummaries] = await Promise.all([
      this.repository.findIssuedHolders(
        costumeIds,
        visits.map((visit) => visit.id),
      ),
      this.photos.summaries(costumeIds),
    ]);

    return {
      startDate,
      endDate,
      visits: buildIssueSheet({
        visits,
        holders,
        photoSummaries,
        today: now.toISOString().split('T')[0],
      }),
    };
  }
}
