import type { BroadcastStatus } from '../src/prisma/generated/client';
import { createTestApp, type TestApp } from './support/test-app';

describe('broadcast persistence constraints (integration)', () => {
  let t: TestApp;
  let userId: number;
  let nextDay = 1;
  let nextPhone = 77075551000;
  let nextCode = 9100;

  beforeAll(async () => {
    t = await createTestApp();
    const user = await t.prisma.user.findUniqueOrThrow({
      where: { login: t.user.login },
    });
    userId = user.id;
  });

  afterAll(async () => {
    await t.close();
  });

  const nextDate = () =>
    new Date(`2026-12-${String(nextDay++).padStart(2, '0')}T00:00:00Z`);

  const createBroadcast = (date: Date, status: BroadcastStatus = 'running') =>
    t.prisma.broadcast.create({
      data: {
        date,
        status,
        createdByUserId: userId,
        templates: { variants: ['Первый', 'Второй', 'Третий', 'Четвёртый'] },
        closingTime: '19:00',
      },
    });

  async function createVisit() {
    return t.prisma.visit.create({
      data: {
        client: {
          create: { name: 'Алия', phone: `+${nextPhone++}` },
        },
        visitCode: String(nextCode++),
        startDateTime: new Date('2026-12-20T00:00:00Z'),
        endDateTime: new Date('2026-12-21T00:00:00Z'),
        issueTimeFrom: '10:00',
        issueTimeTo: '19:00',
        returnTimeUntil: '18:00',
      },
    });
  }

  it('allows only one concurrent active broadcast for a date', async () => {
    const date = nextDate();
    const results = await Promise.allSettled([
      createBroadcast(date),
      createBroadcast(date),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.find((result) => result.status === 'rejected'),
    ).toMatchObject({
      reason: { code: 'P2002' },
    });
  });

  it('keeps a paused broadcast exclusive for its date', async () => {
    const date = nextDate();
    await createBroadcast(date, 'paused');
    await expect(createBroadcast(date)).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it.each(['finished', 'stopped'] as const)(
    'allows a new broadcast after a %s broadcast',
    async (status) => {
      const date = nextDate();
      await createBroadcast(date, status);
      await expect(createBroadcast(date)).resolves.toMatchObject({
        status: 'running',
      });
    },
  );

  it('excludes soft-deleted broadcasts from the active date constraint', async () => {
    const date = nextDate();
    const previous = await createBroadcast(date);
    await t.prisma.broadcast.update({
      where: { id: previous.id },
      data: { deletedAt: new Date('2026-12-01T10:00:00Z') },
    });
    await expect(createBroadcast(date)).resolves.toMatchObject({
      status: 'running',
    });
  });

  it('prevents adding the same client twice to a broadcast', async () => {
    const broadcast = await createBroadcast(nextDate());
    const visit = await createVisit();
    const first = await t.prisma.notification.create({
      data: {
        visitId: visit.id,
        broadcastId: broadcast.id,
        type: 'early_pickup',
      },
    });
    const second = await t.prisma.notification.create({
      data: {
        visitId: visit.id,
        broadcastId: broadcast.id,
        type: 'early_pickup',
      },
    });
    const data = {
      broadcastId: broadcast.id,
      clientId: visit.clientId,
      visitIds: [visit.id],
      variantIndex: 0,
    };
    await t.prisma.broadcastRecipient.create({
      data: { ...data, notificationId: first.id, sortOrder: 0 },
    });
    await expect(
      t.prisma.broadcastRecipient.create({
        data: { ...data, notificationId: second.id, sortOrder: 1 },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('preserves snapshots and uncertain attempt state for recovery', async () => {
    const broadcast = await createBroadcast(nextDate());
    const visit = await createVisit();
    const notification = await t.prisma.notification.create({
      data: {
        visitId: visit.id,
        broadcastId: broadcast.id,
        type: 'early_pickup',
        messageText: 'Здравствуйте, Алия! Код выдачи: 9100.',
      },
    });
    const startedAt = new Date('2026-12-20T10:00:00Z');
    const recipient = await t.prisma.broadcastRecipient.create({
      data: {
        broadcastId: broadcast.id,
        clientId: visit.clientId,
        visitIds: [visit.id],
        sortOrder: 0,
        variantIndex: 2,
        notificationId: notification.id,
        attemptStatus: 'uncertain',
        attemptStartedAt: startedAt,
        errorText: 'Результат запроса не подтверждён',
      },
    });
    const saved = await t.prisma.broadcastRecipient.findUniqueOrThrow({
      where: { id: recipient.id },
      include: { notification: true },
    });
    expect(saved).toMatchObject({
      variantIndex: 2,
      attemptStatus: 'uncertain',
      attemptStartedAt: startedAt,
      notification: { messageText: notification.messageText },
    });
  });

  it('supports skipped notifications while keeping booking fields optional', async () => {
    const visit = await createVisit();
    const booking = await t.prisma.notification.create({
      data: { visitId: visit.id, type: 'booking_confirmation' },
    });
    expect(booking).toMatchObject({
      status: 'pending',
      broadcastId: null,
      messageText: null,
      skipReason: null,
    });
    const skipped = await t.prisma.notification.create({
      data: {
        visitId: visit.id,
        type: 'early_pickup',
        status: 'skipped',
        skipReason: 'stopped',
      },
    });
    expect(skipped).toMatchObject({ status: 'skipped', skipReason: 'stopped' });
  });
});
