import {
  BroadcastRequestSchema,
  DEFAULT_BROADCAST_TEMPLATES,
  buildEarlyPickupMessage,
  type BroadcastCandidateDto,
} from '@costumes/shared';
import { broadcastEstimate, groupBroadcastRecipients } from './broadcast.logic';

const request = {
  date: '2026-12-20',
  visitIds: [1, 2],
  closingTime: '19:00',
};
const candidate = (visitId: number, clientId = 1): BroadcastCandidateDto => ({
  visitId,
  visitCode: String(9100 + visitId),
  issueTimeFrom: '10:00',
  issueTimeTo: '19:00',
  client: { id: clientId, name: 'Алия', phone: '+77071234567' },
  children: ['Маша'],
  costumes: [{ costumeId: visitId, inventoryCode: 'C-0001', name: 'Эльза' }],
  hasPreviousDelivery: true,
  noWhatsapp: false,
  alreadySent: false,
  hasHeldCostume: false,
  selectable: true,
  defaultSelected: true,
});

describe('early pickup messages', () => {
  it.each(DEFAULT_BROADCAST_TEMPLATES)(
    'renders personalized text without unresolved variables',
    (template) => {
      const message = buildEarlyPickupMessage({
        template,
        name: 'Алия',
        codes: ['1234'],
        costumeCount: 1,
        closingTime: '19:30',
      });
      expect(message).toContain('Алия');
      expect(message).toContain('19:30');
      expect(message).toContain('*1234*');
      expect(message).not.toMatch(/[{}]/);
    },
  );
  it('groups only selected visits and renders plural forms and codes', () => {
    const recipients = groupBroadcastRecipients(
      [candidate(1), candidate(2), candidate(3)],
      request,
    );
    expect(recipients).toHaveLength(1);
    expect(recipients[0].visitIds).toEqual([1, 2]);
    expect(recipients[0].message).toContain('Ваши костюмы');
    expect(recipients[0].message).toContain('Ваши коды выдачи: *9101, 9102*');
    expect(recipients[0].message).not.toContain('9103');
  });
  it('alternates four variants deterministically before notification creation', () => {
    const rows = [1, 2, 3, 4, 5].map((id) => candidate(id, id));
    const data = { ...request, visitIds: rows.map((row) => row.visitId) };
    expect(
      groupBroadcastRecipients(rows, data).map((row) => row.variantIndex),
    ).toEqual([0, 1, 2, 3, 0]);
    expect(groupBroadcastRecipients(rows, data)).toEqual(
      groupBroadcastRecipients(rows, data),
    );
  });
  it('rejects malformed closing time and ignores client template overrides', () => {
    expect(
      BroadcastRequestSchema.safeParse({ ...request, closingTime: '25:10' })
        .success,
    ).toBe(false);
    expect(
      groupBroadcastRecipients([candidate(1)], {
        ...request,
        templates: { variants: ['Подмена'] },
      }),
    ).toEqual(groupBroadcastRecipients([candidate(1)], request));
    expect(BroadcastRequestSchema.safeParse(request).success).toBe(true);
  });
});

describe('broadcast duration estimate', () => {
  it('has no pauses before the first or after the last message', () => {
    expect(
      broadcastEstimate({
        pending: 1,
        minDelay: 20,
        maxDelay: 30,
        running: true,
      }).expectedSeconds,
    ).toBe(0);
    expect(
      broadcastEstimate({
        pending: 3,
        minDelay: 20,
        maxDelay: 30,
        running: true,
      }),
    ).toMatchObject({
      minSeconds: 40,
      maxSeconds: 60,
      expectedSeconds: 50,
      includesSendTime: false,
    });
  });
  it('includes the remaining scheduled delay and measured sending time', () => {
    const now = new Date('2026-12-20T10:00:00Z');
    expect(
      broadcastEstimate({
        pending: 2,
        minDelay: 20,
        maxDelay: 30,
        averageSendMs: 1000,
        now,
        nextStepAt: new Date(now.getTime() + 10000),
        running: true,
      }),
    ).toMatchObject({
      minSeconds: 32,
      maxSeconds: 42,
      expectedSeconds: 37,
      includesSendTime: true,
    });
  });
  it('does not promise a finish time while paused', () => {
    expect(
      broadcastEstimate({
        pending: 2,
        minDelay: 20,
        maxDelay: 30,
        running: false,
      }).etaAt,
    ).toBeUndefined();
  });
});
