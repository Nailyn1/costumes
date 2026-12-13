import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  BroadcastProgressSchema,
  BroadcastPreviewResponseSchema,
  type BroadcastRequestDto,
} from '@costumes/shared';
import { createTestApp, type TestApp } from './support/test-app';
import { authed, httpServer, login } from './support/http';
import { BroadcastService } from '../src/broadcast/broadcast.service';
import { NotificationService } from '../src/notification/notification.service';
import { NotificationGateway } from '../src/notification/notification.gateway';
import { WhatsappSendError } from '../src/notification/whatsapp.provider';

describe('early pickup broadcasts (integration)', () => {
  let t: TestApp;
  let api: ReturnType<typeof authed>;
  let service: BroadcastService;
  let nextCode = 9200;
  let nextPhone = 77074441000;
  let nextDay = 1;
  const firstSentText = () =>
    (t.whatsapp.sendMessage.mock.calls as unknown as [string, string][])[0][1];

  beforeAll(async () => {
    t = await createTestApp();
    api = authed(t.app, await login(t.app, t.user));
    service = t.app.get(BroadcastService);
    // Gateway имеет настоящий сервер, но тест проверяет событие отдельно от транспорта.
    jest.spyOn(t.app.get(NotificationGateway), 'emitBroadcastProgress');
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(() => {
    t.whatsapp.sendMessage
      .mockReset()
      .mockImplementation(() => Promise.resolve(randomUUID()));
    t.whatsapp.checkWhatsapp.mockReset().mockResolvedValue(true);
  });

  async function fixture(count = 1) {
    const date = `2026-12-${String(nextDay++).padStart(2, '0')}`;
    const client = await t.prisma.client.create({
      data: { name: 'Алия', phone: `+${nextPhone++}` },
    });
    const child = await t.prisma.child.create({
      data: { name: 'Маша', clientId: client.id },
    });
    const costume = await t.prisma.costume.create({ data: { name: 'Эльза' } });
    const visits = [];
    for (let i = 0; i < count; i++) {
      const visit = await t.prisma.visit.create({
        data: {
          clientId: client.id,
          visitCode: String(nextCode++),
          startDateTime: new Date(`${date}T00:00:00Z`),
          endDateTime: new Date(`${date}T23:00:00Z`),
          issueTimeFrom: '10:00',
          issueTimeTo: '19:00',
          returnTimeUntil: '18:00',
        },
      });
      await t.prisma.order.create({
        data: {
          visitId: visit.id,
          clientId: client.id,
          childId: child.id,
          costumeId: costume.id,
          startDateTime: visit.startDateTime,
          endDateTime: visit.endDateTime,
          rentPrice: 5000,
        },
      });
      visits.push(visit);
    }
    await t.prisma.notification.create({
      data: {
        visitId: visits[0].id,
        type: 'booking_confirmation',
        status: 'delivered',
      },
    });
    const request: BroadcastRequestDto = {
      date,
      visitIds: visits.map((visit) => visit.id),
      closingTime: '19:00',
    };
    return { date, client, visits, request };
  }
  async function launch(request: BroadcastRequestDto) {
    const response = await api.post('/broadcasts').send(request).expect(201);
    BroadcastProgressSchema.parse(response.body);
    const id = (response.body as { id: number }).id;
    return t.prisma.broadcast.findUniqueOrThrow({ where: { id } });
  }
  async function step(id: number) {
    const row = await t.prisma.broadcast.findUniqueOrThrow({ where: { id } });
    // Этот помощник моделирует истечение паузы; её восстановление тестируется отдельно.
    await t.prisma.broadcastRecipient.updateMany({
      where: { broadcastId: id, attemptFinishedAt: { not: null } },
      data: { attemptFinishedAt: new Date(Date.now() - 31000) },
    });
    await t.prisma.broadcast.update({
      where: { id },
      data: { nextStepAt: null },
    });
    await service.step(id, row.stepSequence);
  }

  it('requires authentication, validates dates and uses static templates', async () => {
    const empty = await api
      .get('/broadcasts/active?date=2026-01-01')
      .expect(200);
    expect(empty.body).toBeNull();
    await request(httpServer(t.app))
      .get('/broadcasts/early-pickup/candidates?date=2026-12-20')
      .expect(401);
    await api.get('/broadcasts/early-pickup/candidates?date=bad').expect(400);
    const f = await fixture();
    await api
      .post('/broadcasts/early-pickup/preview')
      .send({ ...f.request, closingTime: '25:00' })
      .expect(400);
    const staticPreview = await api
      .post('/broadcasts/early-pickup/preview')
      .send({
        ...f.request,
        templates: { variants: ['bad', 'bad', 'bad', 'bad'] },
      })
      .expect(200);
    const parsedPreview = BroadcastPreviewResponseSchema.parse(
      staticPreview.body,
    );
    expect(parsedPreview.recipients[0].message).toContain(
      'Здравствуйте, Алия!',
    );
    expect(parsedPreview.recipients[0].message).not.toContain('bad');
  });
  it('accepts delivered without a client reply and groups selected visits', async () => {
    const f = await fixture(2);
    const candidates = await service.candidates(f.date);
    expect(
      candidates.every((row) => row.defaultSelected && row.hasPreviousDelivery),
    ).toBe(true);
    const preview = await service.preview(f.request);
    const httpPreview = await api
      .post('/broadcasts/early-pickup/preview')
      .send(f.request)
      .expect(200);
    BroadcastPreviewResponseSchema.parse(httpPreview.body);
    expect(preview.messageCount).toBe(1);
    const broadcast = await launch(f.request);
    await step(broadcast.id);
    expect(t.whatsapp.sendMessage).toHaveBeenCalledTimes(1);
    expect(firstSentText()).toBe(preview.recipients[0].message);
    expect(await service.detail(broadcast.id)).toMatchObject({
      status: 'finished',
      sent: 1,
      pending: 0,
    });
    expect(
      (await service.candidates(f.date)).every(
        (row) => !row.selectable && row.alreadySent,
      ),
    ).toBe(true);
  });
  it('rejects a second active launch and replays an idempotent create', async () => {
    const f = await fixture();
    const key = randomUUID();
    const first = await api
      .post('/broadcasts')
      .set('X-Idempotency-Key', key)
      .send(f.request)
      .expect(201);
    const repeated = await api
      .post('/broadcasts')
      .set('X-Idempotency-Key', key)
      .send(f.request)
      .expect(201);
    expect(repeated.body).toEqual(first.body);
    await api.post('/broadcasts').send(f.request).expect(409);
  });
  it('drops issued visits from the message and skips fully cancelled bookings', async () => {
    const f = await fixture(2);
    const broadcast = await launch(f.request);
    await t.prisma.visit.update({
      where: { id: f.visits[0].id },
      data: { status: 'issued' },
    });
    await step(broadcast.id);
    expect(firstSentText()).toContain(f.visits[1].visitCode);
    expect(firstSentText()).not.toContain(f.visits[0].visitCode);
    const cancelled = await fixture();
    const other = await launch(cancelled.request);
    await t.prisma.visit.update({
      where: { id: cancelled.visits[0].id },
      data: { status: 'cancelled' },
    });
    await step(other.id);
    expect(await service.detail(other.id)).toMatchObject({
      skipped: 1,
      sent: 0,
    });
  });
  it('pauses offline and resumes without queued retries', async () => {
    const f = await fixture();
    const broadcast = await launch(f.request);
    await api.post(`/broadcasts/${broadcast.id}/pause`).expect(200);
    await api.post(`/broadcasts/${broadcast.id}/resume`).expect(200);
    const auth = jest
      .spyOn(t.app.get(NotificationService), 'isInstanceAuthorized')
      .mockResolvedValue(false);
    await step(broadcast.id);
    expect(await service.detail(broadcast.id)).toMatchObject({
      status: 'paused',
      pausedReason: 'whatsapp_offline',
    });
    expect(t.whatsapp.sendMessage).not.toHaveBeenCalled();
    auth.mockRestore();
    await service.control(broadcast.id, 'resume');
    await step(broadcast.id);
    expect(t.whatsapp.sendMessage).toHaveBeenCalledTimes(1);
  });
  it('stops pending messages and rejects both manual resend commands', async () => {
    const f = await fixture();
    const broadcast = await launch(f.request);
    await api.post(`/broadcasts/${broadcast.id}/stop`).expect(200);
    await step(broadcast.id);
    expect(t.whatsapp.sendMessage).not.toHaveBeenCalled();
    const progress = await service.detail(broadcast.id);
    expect(progress).toMatchObject({ status: 'stopped', skipped: 1 });
    const notifications = t.app.get(NotificationService);
    const logger = { info: jest.fn(), bindings: () => ({}) };
    await expect(
      notifications.handleManualResend(
        progress.recipients[0].notificationId,
        logger as never,
      ),
    ).rejects.toThrow('Пропущенное');
    await expect(
      notifications.handleUpdatePhoneAndResend(
        progress.recipients[0].notificationId,
        '+77070000000',
        logger as never,
      ),
    ).rejects.toThrow('Пропущенное');
    expect(
      (await t.prisma.client.findUniqueOrThrow({ where: { id: f.client.id } }))
        .phone,
    ).toBe(f.client.phone);
  });
  it('records uncertain sends without retrying or allowing reselection', async () => {
    const f = await fixture();
    const broadcast = await launch(f.request);
    t.whatsapp.sendMessage.mockRejectedValueOnce(new WhatsappSendError(true));
    await step(broadcast.id);
    expect(await service.detail(broadcast.id)).toMatchObject({
      status: 'paused',
      pausedReason: 'uncertain_delivery',
      uncertain: 1,
    });
    await service.control(broadcast.id, 'resume');
    await step(broadcast.id);
    expect(t.whatsapp.sendMessage).toHaveBeenCalledTimes(1);
    expect((await service.candidates(f.date))[0].selectable).toBe(false);
  });
  it('filters notifications by type and shows the actual saved invitation', async () => {
    const f = await fixture();
    const broadcast = await launch(f.request);
    await step(broadcast.id);
    const response = await api
      .get('/visits/notification?type=early_pickup')
      .expect(200);
    const items = (
      response.body as { items: { type: string; message: string }[] }
    ).items;
    expect(items.every((item) => item.type === 'early_pickup')).toBe(true);
    expect(
      items.some((item) => item.message.includes('раньше назначенного')),
    ).toBe(true);
  });
  it('finds a grouped invitation by either visit code and a child from the second visit', async () => {
    const f = await fixture(2);
    const child = await t.prisma.child.create({
      data: { name: 'Зарина', clientId: f.client.id },
    });
    await t.prisma.order.updateMany({
      where: { visitId: f.visits[1].id },
      data: { childId: child.id },
    });
    const broadcast = await launch(f.request);
    await step(broadcast.id);
    const progress = await service.detail(broadcast.id);
    for (const query of [
      ...f.visits.map((visit) => visit.visitCode),
      child.name,
    ]) {
      const response = await api
        .get(
          `/visits/notification-search?q=${encodeURIComponent(query)}&type=early_pickup`,
        )
        .expect(200);
      expect(response.body).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            notificationId: progress.recipients[0].notificationId,
          }),
        ]),
      );
    }
  });
  it('schedules one next message with a 20–30 second pause and pauses after three definite errors', async () => {
    const fixtures = await Promise.all([fixture(), fixture(), fixture()]);
    const first = fixtures[0];
    for (const f of fixtures.slice(1))
      await t.prisma.visit.update({
        where: { id: f.visits[0].id },
        data: { startDateTime: first.visits[0].startDateTime },
      });
    const broadcast = await launch({
      ...first.request,
      visitIds: fixtures.flatMap((f) => f.request.visitIds),
    });
    t.whatsapp.sendMessage.mockRejectedValue(new WhatsappSendError(false));
    await step(broadcast.id);
    const calls = t.broadcastQueue.add.mock.calls as unknown as [
      string,
      { id: number },
      { delay: number },
    ][];
    const next = calls.filter((call) => call[1].id === broadcast.id).at(-1)!;
    expect(next[2].delay).toBeGreaterThanOrEqual(19000);
    expect(next[2].delay).toBeLessThanOrEqual(30000);
    await step(broadcast.id);
    await step(broadcast.id);
    expect(await service.detail(broadcast.id)).toMatchObject({
      status: 'paused',
      pausedReason: 'send_errors',
      failed: 3,
    });
    expect(t.whatsapp.sendMessage).toHaveBeenCalledTimes(3);
  });

  it('recovers an interrupted request as uncertain without sending it again', async () => {
    const f = await fixture();
    const broadcast = await launch(f.request);
    await t.prisma.broadcastRecipient.updateMany({
      where: { broadcastId: broadcast.id },
      data: { attemptStatus: 'sending', attemptStartedAt: new Date() },
    });
    await service.recover();
    expect(await service.detail(broadcast.id)).toMatchObject({
      status: 'paused',
      pausedReason: 'uncertain_delivery',
      uncertain: 1,
    });
    expect(t.whatsapp.sendMessage).not.toHaveBeenCalled();
  });
  it('keeps the delay after a saved successful send even if nextStepAt was not persisted', async () => {
    const f = await fixture();
    const broadcast = await launch(f.request);
    const finishedAt = new Date();
    await t.prisma.broadcastRecipient.updateMany({
      where: { broadcastId: broadcast.id },
      data: { attemptStatus: 'resolved', attemptFinishedAt: finishedAt },
    });
    await service.recover();
    const calls = t.broadcastQueue.add.mock.calls as unknown as [
      string,
      { id: number },
      { delay: number },
    ][];
    const next = calls.filter((call) => call[1].id === broadcast.id).at(-1)!;
    expect(next[2].delay).toBeGreaterThan(19000);
    expect(next[2].delay).toBeLessThanOrEqual(20000);
  });

  it('leaves an active sender untouched while its Redis lock is held', async () => {
    const f = await fixture();
    const broadcast = await launch(f.request);
    await t.prisma.broadcastRecipient.updateMany({
      where: { broadcastId: broadcast.id },
      data: { attemptStatus: 'sending' },
    });
    const key = `broadcast:${broadcast.id}:lock`;
    await t.redis.set(key, 'live-worker', 'PX', 120000);
    try {
      await service.recover();
      expect(await service.detail(broadcast.id)).toMatchObject({
        status: 'running',
        uncertain: 0,
      });
      expect(await t.redis.get(key)).toBe('live-worker');
    } finally {
      await t.redis.del(key);
    }
  });
});
