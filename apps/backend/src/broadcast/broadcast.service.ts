import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { randomInt, randomUUID } from 'node:crypto';
import {
  BroadcastRequestSchema,
  BroadcastTemplatesSchema,
  DEFAULT_BROADCAST_TEMPLATES,
  buildEarlyPickupMessage,
} from '@costumes/shared';
import type {
  BroadcastCandidateDto,
  BroadcastPreviewResponseDto,
  BroadcastProgressDto,
  BroadcastRequestDto,
} from '@costumes/shared';
import {
  BroadcastRepository,
  type BroadcastDetail,
} from './broadcast.repository';
import { broadcastEstimate, groupBroadcastRecipients } from './broadcast.logic';
import { IssueSheetRepository } from '../visit-order/issue-sheet/issue-sheet.repository';
import { buildIssueSheet } from '../visit-order/issue-sheet/issue-sheet';
import { NotificationRepository } from '../notification/notification.repository';
import { NotificationService } from '../notification/notification.service';
import { NotificationGateway } from '../notification/notification.gateway';
import { WhatsappSendError } from '../notification/whatsapp.provider';
import { REDIS_CLIENT } from '../redis/redis.constants';

@Injectable()
export class BroadcastService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  readonly minDelay: number;
  readonly maxDelay: number;
  constructor(
    private readonly repository: BroadcastRepository,
    private readonly issueSheet: IssueSheetRepository,
    private readonly notificationRepository: NotificationRepository,
    private readonly notifications: NotificationService,
    private readonly gateway: NotificationGateway,
    private readonly config: ConfigService,
    @InjectQueue('broadcasts') private readonly queue: Queue,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {
    this.minDelay = Number(config.get('BROADCAST_DELAY_MIN_SEC') ?? 20);
    this.maxDelay = Number(config.get('BROADCAST_DELAY_MAX_SEC') ?? 30);
    if (
      !Number.isInteger(this.minDelay) ||
      !Number.isInteger(this.maxDelay) ||
      this.minDelay < 1 ||
      this.maxDelay < this.minDelay
    )
      throw new Error(
        'Проверьте BROADCAST_DELAY_MIN_SEC и BROADCAST_DELAY_MAX_SEC',
      );
  }

  async onModuleInit() {
    if (this.config.get('NODE_ENV') === 'test') return;
    await this.queue.setGlobalConcurrency(1);
    await this.recover();
    this.timer = setInterval(() => {
      void this.recover().catch(() => undefined);
    }, 10000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async candidates(date: string): Promise<BroadcastCandidateDto[]> {
    const from = new Date(`${date}T00:00:00Z`);
    const raw = await this.issueSheet.findReservedVisits(
      from,
      new Date(from.getTime() + 86400000 - 1),
    );
    const visits = raw
      .filter((visit) => visit.client.deletedAt === null)
      .map((visit) => ({
        ...visit,
        orders: visit.orders.filter(
          (order) =>
            order.status === 'reserved' &&
            order.child.deletedAt === null &&
            order.costume.deletedAt === null,
        ),
      }))
      .filter((visit) => visit.orders.length > 0);
    const ids = [...new Set(visits.map((visit) => visit.clientId))];
    const [holders, delivered, history] = await Promise.all([
      this.issueSheet.findIssuedHolders(
        [
          ...new Set(
            visits.flatMap((visit) =>
              visit.orders.map((order) => order.costumeId),
            ),
          ),
        ],
        visits.map((visit) => visit.id),
      ),
      this.notificationRepository.findClientIdsWithConfirmedWhatsapp(ids),
      this.repository.history(ids, from),
    ]);
    const sheet = buildIssueSheet({
      visits,
      holders,
      photoSummaries: new Map(),
      today: new Date().toISOString().slice(0, 10),
    });
    return sheet.map((visit) => {
      const source = visits.find((row) => row.id === visit.visitId)!;
      const records = history.rows.filter(
        (row) => row.visit.clientId === source.clientId,
      );
      const latest = records[0];
      const noWhatsapp =
        latest?.status === 'noAccount' &&
        latest.visit.client.updatedAt <= latest.createdAt;
      const alreadySent = records.some(
        (row) =>
          row.type === 'early_pickup' &&
          row.broadcast?.date.getTime() === from.getTime() &&
          (!['failed', 'skipped', 'noAccount'].includes(row.status) ||
            ['sending', 'uncertain'].includes(
              row.broadcastRecipient?.attemptStatus ?? '',
            )),
      );
      const hasPreviousDelivery = delivered.has(source.clientId);
      const hasHeldCostume = visit.orders.some((order) => order.heldBy);
      return {
        visitId: visit.visitId,
        visitCode: visit.visitCode,
        issueTimeFrom: visit.issueTimeFrom,
        issueTimeTo: visit.issueTimeTo,
        client: {
          id: source.clientId,
          name: source.client.name,
          phone: source.client.phone,
        },
        children: [...new Set(visit.orders.map((order) => order.childName))],
        costumes: visit.orders.map((order) => ({
          costumeId: order.costumeId,
          inventoryCode: order.inventoryCode,
          name: order.costumeName,
          ...(order.heldBy ? { heldBy: order.heldBy } : {}),
        })),
        hasPreviousDelivery,
        noWhatsapp,
        alreadySent,
        hasHeldCostume,
        selectable: !noWhatsapp && !alreadySent,
        defaultSelected:
          !noWhatsapp && !alreadySent && hasPreviousDelivery && !hasHeldCostume,
      };
    });
  }

  async preview(
    input: BroadcastRequestDto,
    enforceSelectable = true,
  ): Promise<BroadcastPreviewResponseDto> {
    const request = BroadcastRequestSchema.parse(input);
    const candidates = await this.candidates(request.date);
    const selected = [...new Set(request.visitIds)];
    if (
      selected.some(
        (id) =>
          !candidates.some(
            (row) =>
              row.visitId === id && (!enforceSelectable || row.selectable),
          ),
      )
    )
      throw new BadRequestException(
        'Выбранные визиты изменились или недоступны для рассылки. Обновите список',
      );
    const recipients = groupBroadcastRecipients(candidates, request);
    return {
      date: request.date,
      visitCount: selected.length,
      messageCount: recipients.length,
      recipients,
      estimate: broadcastEstimate({
        pending: recipients.length,
        minDelay: this.minDelay,
        maxDelay: this.maxDelay,
        running: true,
      }),
    };
  }

  async create(request: BroadcastRequestDto, userId: number) {
    const existing = await this.repository.findForDate(
      new Date(`${request.date}T00:00:00Z`),
    );
    if (existing && ['running', 'paused'].includes(existing.status))
      throw new ConflictException('На эту дату уже запущена рассылка');
    const preview = await this.preview(request);
    try {
      const id = await this.repository.transaction(async (tx) => {
        const date = new Date(`${request.date}T00:00:00Z`);
        const visits = await tx.visits(request.visitIds, date);
        if (
          visits.length !== new Set(request.visitIds).size ||
          visits.some((visit) => visit.orders.length === 0)
        )
          throw new ConflictException('Брони изменились. Обновите список');
        const history = await tx.history(
          preview.recipients.map((row) => row.clientId),
          date,
        );
        if (
          history.rows.some(
            (row) =>
              row.type === 'early_pickup' &&
              row.broadcast?.date.getTime() === date.getTime() &&
              (!['failed', 'skipped', 'noAccount'].includes(row.status) ||
                ['sending', 'uncertain'].includes(
                  row.broadcastRecipient?.attemptStatus ?? '',
                )),
          )
        )
          throw new ConflictException(
            'Клиенту уже отправляли приглашение на эту дату',
          );
        const broadcast = await tx.create({
          date,
          createdByUser: { connect: { id: userId } },
          templates: { variants: [...DEFAULT_BROADCAST_TEMPLATES] },
          closingTime: request.closingTime,
        });
        for (const [index, row] of preview.recipients.entries()) {
          const notification = await tx.createNotification({
            visitId: row.visitIds[0],
            broadcastId: broadcast.id,
            type: 'early_pickup',
            traceId: `broadcast-${broadcast.id}`,
          });
          await tx.createRecipient({
            broadcastId: broadcast.id,
            clientId: row.clientId,
            visitIds: row.visitIds,
            sortOrder: index,
            variantIndex: row.variantIndex,
            notificationId: notification.id,
          });
        }
        return broadcast.id;
      });
      await this.schedule(id);
      return this.emit(id);
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        ['P2002', 'P2034'].includes(String(error.code))
      )
        throw new ConflictException(
          'На эту дату уже запущена рассылка или данные изменились. Обновите список',
        );
      throw error;
    }
  }

  async detail(id: number): Promise<BroadcastProgressDto> {
    const row = await this.repository.find(id);
    if (!row) throw new NotFoundException('Рассылка не найдена');
    const codes = await this.repository.visitCodes(
      row.recipients.flatMap((recipient) => recipient.visitIds),
    );
    const recipients = row.recipients.map((recipient) => ({
      clientId: recipient.clientId,
      clientName: recipient.client.name,
      phone: recipient.client.phone,
      visitIds: recipient.visitIds,
      visitCodes: recipient.visitIds.flatMap((id) =>
        codes
          .filter((visit) => visit.id === id)
          .map((visit) => visit.visitCode),
      ),
      notificationId: recipient.notificationId,
      status: recipient.notification.status,
      ...(recipient.notification.skipReason
        ? { skipReason: recipient.notification.skipReason }
        : {}),
      attemptStatus: recipient.attemptStatus,
      ...(recipient.errorText || recipient.notification.errorText
        ? {
            errorText:
              recipient.errorText ?? recipient.notification.errorText ?? '',
          }
        : {}),
    }));
    const uncertain = recipients.filter(
      (recipient) => recipient.attemptStatus === 'uncertain',
    ).length;
    const count = (statuses: string[]) =>
      recipients.filter(
        (recipient) =>
          recipient.attemptStatus !== 'uncertain' &&
          statuses.includes(recipient.status),
      ).length;
    const pending = count(['pending']);
    const durations = row.recipients.flatMap((recipient) =>
      recipient.attemptFinishedAt && recipient.attemptStartedAt
        ? [
            recipient.attemptFinishedAt.getTime() -
              recipient.attemptStartedAt.getTime(),
          ]
        : [],
    );
    return {
      id,
      date: row.date.toISOString().slice(0, 10),
      status: row.status,
      ...(row.pausedReason ? { pausedReason: row.pausedReason } : {}),
      createdByUserId: row.createdByUserId,
      createdAt: row.createdAt.toISOString(),
      startedAt: row.startedAt.toISOString(),
      ...(row.finishedAt ? { finishedAt: row.finishedAt.toISOString() } : {}),
      templates: BroadcastTemplatesSchema.parse(row.templates),
      closingTime: row.closingTime,
      total: recipients.length,
      sent: count(['sent', 'delivered', 'read', 'isConfirmed']),
      skipped: count(['skipped']),
      failed: count(['failed']),
      noAccount: count(['noAccount']),
      pending,
      uncertain,
      recipients,
      estimate: broadcastEstimate({
        pending,
        minDelay: this.minDelay,
        maxDelay: this.maxDelay,
        ...(durations.length
          ? {
              averageSendMs:
                durations.reduce((a, b) => a + b, 0) / durations.length,
            }
          : {}),
        nextStepAt: this.nextStepAt(row),
        running: row.status === 'running',
      }),
    };
  }
  async active(date: string) {
    const row = await this.repository.findForDate(
      new Date(`${date}T00:00:00Z`),
    );
    return row ? this.detail(row.id) : null;
  }
  private async emit(id: number) {
    const progress = await this.detail(id);
    this.gateway.emitBroadcastProgress({ broadcast: progress });
    return progress;
  }
  async control(id: number, action: 'pause' | 'resume' | 'stop') {
    const row = await this.repository.find(id);
    if (!row) throw new NotFoundException('Рассылка не найдена');
    if (!['running', 'paused'].includes(row.status))
      throw new ConflictException('Рассылка уже завершена');
    await this.repository.transaction(async (tx) => {
      const changed = await tx.update(
        { id, status: { in: ['running', 'paused'] }, deletedAt: null },
        {
          status:
            action === 'stop'
              ? 'stopped'
              : action === 'pause'
                ? 'paused'
                : 'running',
          pausedReason: action === 'pause' ? 'manual' : null,
          ...(action === 'stop' ? { finishedAt: new Date() } : {}),
        },
      );
      if (!changed.count)
        throw new ConflictException('Состояние рассылки изменилось');
      if (action === 'stop') {
        const current = await tx.find(id);
        const ids = current!.recipients
          .filter(
            (recipient) =>
              recipient.attemptStatus === 'pending' &&
              recipient.notification.status === 'pending',
          )
          .map((recipient) => recipient.notificationId);
        await tx.updateNotifications(
          { id: { in: ids } },
          { status: 'skipped', skipReason: 'stopped' },
        );
        await tx.updateRecipients(
          { broadcastId: id, notificationId: { in: ids } },
          { attemptStatus: 'resolved' },
        );
      }
    });
    if (action === 'resume') await this.schedule(id);
    return this.emit(id);
  }
  private async schedule(id: number) {
    const row = await this.repository.find(id);
    if (!row || row.status !== 'running') return;
    await this.queue.add(
      'broadcast-step',
      { id, seq: row.stepSequence },
      {
        jobId: `broadcast-${id}-step-${row.stepSequence}`,
        delay: Math.max(0, (this.nextStepAt(row)?.getTime() ?? 0) - Date.now()),
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  }
  private nextStepAt(row: BroadcastDetail): Date | null {
    // Отправка могла сохраниться до nextStepAt: восстановление не сокращает паузу.
    const finished = row.recipients.reduce(
      (latest, recipient) =>
        Math.max(latest, recipient.attemptFinishedAt?.getTime() ?? 0),
      0,
    );
    const timestamp = Math.max(
      row.nextStepAt?.getTime() ?? 0,
      finished ? finished + this.minDelay * 1000 : 0,
    );
    return timestamp ? new Date(timestamp) : null;
  }
  async recover() {
    for (const row of await this.repository.running()) {
      await this.withLock(row.id, async () => {
        const current = await this.repository.find(row.id);
        if (!current || current.status !== 'running') return;
        const sending = current.recipients.filter(
          (recipient) => recipient.attemptStatus === 'sending',
        );
        if (sending.length) {
          await this.repository.transaction(async (tx) => {
            const ids = sending.map((recipient) => recipient.notificationId);
            await tx.updateRecipients(
              { broadcastId: row.id, attemptStatus: 'sending' },
              {
                attemptStatus: 'uncertain',
                errorText:
                  'Результат отправки не подтверждён после перезапуска',
              },
            );
            await tx.updateNotifications(
              { id: { in: ids }, status: 'pending' },
              {
                status: 'failed',
                errorText: 'Результат отправки не подтверждён',
              },
            );
            await tx.update(
              { id: row.id, status: 'running' },
              { status: 'paused', pausedReason: 'uncertain_delivery' },
            );
          });
          await this.emit(row.id);
        } else await this.schedule(row.id);
      });
    }
  }

  private async withLock(id: number, work: () => Promise<void>) {
    const key = `broadcast:${id}:lock`;
    const token = randomUUID();
    if ((await this.redis.set(key, token, 'PX', 120000, 'NX')) !== 'OK') return;
    const renew = setInterval(() => {
      void this.redis
        .eval(
          "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('pexpire',KEYS[1],120000) end return 0",
          1,
          key,
          token,
        )
        .catch(() => undefined);
    }, 10000);
    renew.unref();
    try {
      await work();
    } finally {
      clearInterval(renew);
      await this.redis.eval(
        "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end return 0",
        1,
        key,
        token,
      );
    }
  }

  async step(id: number, seq: number) {
    await this.withLock(id, async () => {
      const row = await this.repository.find(id);
      if (
        !row ||
        row.status !== 'running' ||
        row.stepSequence !== seq ||
        (this.nextStepAt(row)?.getTime() ?? 0) > Date.now()
      )
        return;
      if (!(await this.notifications.isInstanceAuthorized())) {
        await this.repository.update(
          { id, status: 'running' },
          { status: 'paused', pausedReason: 'whatsapp_offline' },
        );
        await this.emit(id);
        return;
      }
      const recipient = row.recipients.find(
        (entry) =>
          entry.attemptStatus === 'pending' &&
          entry.notification.status === 'pending',
      );
      if (!recipient) {
        await this.repository.update(
          { id, status: 'running' },
          { status: 'finished', finishedAt: new Date() },
        );
        await this.emit(id);
        return;
      }
      const visits = (
        await this.repository.visits(recipient.visitIds, row.date)
      ).filter((visit) => visit.orders.length);
      const message = visits.length
        ? buildEarlyPickupMessage({
            template: BroadcastTemplatesSchema.parse(row.templates).variants[
              recipient.variantIndex
            ],
            name: visits[0].client.name,
            codes: visits.map((visit) => visit.visitCode),
            costumeCount: visits.reduce(
              (sum, visit) => sum + visit.orders.length,
              0,
            ),
            closingTime: row.closingTime,
          })
        : '';
      const claimed = await this.repository.transaction(async (tx) => {
        const changed = await tx.update(
          { id, status: 'running', stepSequence: seq, deletedAt: null },
          { stepSequence: { increment: 1 } },
        );
        if (!changed.count) return false;
        const claim = await tx.updateRecipients(
          {
            id: recipient.id,
            attemptStatus: 'pending',
            notification: { status: 'pending' },
          },
          {
            attemptStatus: visits.length ? 'sending' : 'resolved',
            attemptStartedAt: new Date(),
          },
        );
        if (!claim.count)
          throw new ConflictException('Получатель уже обработан');
        await tx.updateNotifications(
          { id: recipient.notificationId },
          visits.length
            ? { messageText: message, visitId: visits[0].id }
            : { status: 'skipped', skipReason: 'visit_not_reserved' },
        );
        return true;
      });
      if (!claimed) return;
      let errorCount = row.consecutiveErrors;
      if (visits.length) {
        try {
          const availability =
            await this.notifications.checkWhatsappAvailability(
              visits[0].client.phone,
              false,
              recipient.clientId,
            );
          if (availability === 'unknown') throw new WhatsappSendError(false);
          // Проверка сразу перед внешним запросом: stop/pause не запускает следующую отправку.
          const current = await this.repository.find(id);
          if (current?.status !== 'running') {
            await this.repository.updateRecipients(
              { id: recipient.id },
              {
                attemptStatus:
                  current?.status === 'stopped' ? 'resolved' : 'pending',
              },
            );
            if (current?.status === 'stopped')
              await this.repository.updateNotifications(
                { id: recipient.notificationId, status: 'pending' },
                { status: 'skipped', skipReason: 'stopped' },
              );
            await this.emit(id);
            return;
          }
          await this.notifications.sendText(recipient.notificationId, message);
          errorCount = 0;
          await this.repository.updateRecipients(
            { id: recipient.id },
            {
              attemptStatus: 'resolved',
              attemptFinishedAt: new Date(),
              errorText: null,
              visitIds: visits.map((visit) => visit.id),
            },
          );
        } catch (error) {
          const uncertain =
            !(error instanceof WhatsappSendError) || error.uncertain;
          await this.repository.updateRecipients(
            { id: recipient.id },
            {
              attemptStatus: uncertain ? 'uncertain' : 'resolved',
              attemptFinishedAt: new Date(),
              errorText: uncertain
                ? 'Результат отправки не подтверждён; автоматического повтора нет'
                : 'Не удалось отправить сообщение',
            },
          );
          await this.repository.updateNotifications(
            {
              id: recipient.notificationId,
              status: { in: ['pending', 'failed'] },
            },
            {
              status: 'failed',
              errorText: uncertain
                ? 'Результат отправки не подтверждён'
                : 'Не удалось отправить сообщение',
            },
          );
          errorCount++;
          if (uncertain || errorCount >= 3)
            await this.repository.update(
              { id, status: 'running' },
              {
                status: 'paused',
                pausedReason: uncertain ? 'uncertain_delivery' : 'send_errors',
              },
            );
        }
      }
      const delay = randomInt(this.minDelay, this.maxDelay + 1) * 1000;
      await this.repository.update(
        { id },
        {
          consecutiveErrors: errorCount,
          nextStepAt: new Date(Date.now() + delay),
        },
      );
      const after = await this.repository.find(id);
      if (after?.status === 'running') {
        if (
          after.recipients.some(
            (entry) =>
              entry.attemptStatus === 'pending' &&
              entry.notification.status === 'pending',
          )
        )
          await this.schedule(id);
        else
          await this.repository.update(
            { id, status: 'running' },
            { status: 'finished', finishedAt: new Date(), nextStepAt: null },
          );
      }
      await this.emit(id);
    });
  }
}
