import { BroadcastService } from './broadcast.service';

function fixture() {
  const finishedAt = new Date();
  const row = {
    id: 1,
    status: 'running',
    stepSequence: 1,
    nextStepAt: null as Date | null,
    recipients: [
      {
        notificationId: 10,
        attemptStatus: 'resolved',
        notification: { status: 'sent' },
        attemptFinishedAt: finishedAt,
      },
      {
        notificationId: 11,
        attemptStatus: 'pending',
        notification: { status: 'pending' },
        attemptFinishedAt: null,
      },
    ],
  };
  const repository = {
    running: jest.fn().mockResolvedValue([{ id: 1 }]),
    find: jest.fn().mockResolvedValue(row),
    updateRecipients: jest.fn(),
    updateNotifications: jest.fn(),
    update: jest.fn(),
    transaction: jest.fn(),
  };
  repository.transaction.mockImplementation(
    (work: (tx: typeof repository) => unknown) => work(repository),
  );
  const redis = {
    exists: jest.fn().mockResolvedValue(0),
    set: jest.fn().mockResolvedValue('OK'),
    eval: jest.fn(),
  };
  const queue = { add: jest.fn() };
  const notifications = { isInstanceAuthorized: jest.fn() };
  const service = new BroadcastService(
    repository as never,
    {} as never,
    {} as never,
    notifications as never,
    { emitBroadcastProgress: jest.fn() } as never,
    { get: () => undefined } as never,
    queue as never,
    redis as never,
  );
  jest.spyOn(service, 'detail').mockResolvedValue({} as never);
  return { service, repository, redis, queue, notifications, finishedAt, row };
}

describe('broadcast recovery', () => {
  it('does not inspect or change a live sender when lock acquisition loses the race', async () => {
    const f = fixture();
    f.redis.set.mockResolvedValue(null);
    f.repository.find.mockResolvedValue({
      ...f.row,
      recipients: [{ notificationId: 10, attemptStatus: 'sending' }],
    });
    await f.service.recover();
    expect(f.repository.find).not.toHaveBeenCalled();
    expect(f.repository.updateRecipients).not.toHaveBeenCalled();
  });

  it('holds the shared lock while recovery reads state so a worker cannot start', async () => {
    const f = fixture();
    let entered!: () => void;
    let release!: (row: typeof f.row) => void;
    const reading = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const loaded = new Promise<typeof f.row>((resolve) => {
      release = resolve;
    });
    f.repository.find.mockImplementationOnce(() => {
      entered();
      return loaded;
    });
    f.redis.set.mockResolvedValueOnce('OK').mockResolvedValue(null);
    const recovery = f.service.recover();
    await reading;
    try {
      await f.service.step(1, 1);
      expect(f.notifications.isInstanceAuthorized).not.toHaveBeenCalled();
      expect(f.redis.set.mock.calls.map((call: unknown[]) => call[0])).toEqual([
        'broadcast:1:lock',
        'broadcast:1:lock',
      ]);
    } finally {
      release(f.row);
      await recovery;
    }
    expect(f.redis.eval).toHaveBeenCalledTimes(1);
  });

  it.each([null, new Date(Date.now() - 60000)])(
    'keeps the minimum gap after a send when persisted nextStepAt is %s',
    async (nextStepAt) => {
      const f = fixture();
      f.row.nextStepAt = nextStepAt;
      await f.service.recover();
      const calls = f.queue.add.mock.calls as unknown as [
        string,
        unknown,
        { delay: number },
      ][];
      const options = calls[0][2];
      expect(options.delay).toBeGreaterThan(19000);
      expect(options.delay).toBeLessThanOrEqual(20000);
    },
  );

  it('does not send a recovered step before the minimum gap has elapsed', async () => {
    const f = fixture();
    await f.service.step(1, 1);
    expect(f.notifications.isInstanceAuthorized).not.toHaveBeenCalled();
    expect(f.redis.eval).toHaveBeenCalled();
  });
});
