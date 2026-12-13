import type {
  BroadcastCandidateDto,
  BroadcastEstimateDto,
  BroadcastPreviewRecipientDto,
  BroadcastRequestDto,
} from '@costumes/shared';
import {
  buildEarlyPickupMessage,
  DEFAULT_BROADCAST_TEMPLATES,
} from '@costumes/shared';

export function groupBroadcastRecipients(
  candidates: BroadcastCandidateDto[],
  request: BroadcastRequestDto,
): BroadcastPreviewRecipientDto[] {
  const selected = new Set(request.visitIds);
  const groups = new Map<number, BroadcastCandidateDto[]>();
  candidates
    .filter((row) => selected.has(row.visitId))
    .forEach((row) => {
      groups.set(row.client.id, [...(groups.get(row.client.id) ?? []), row]);
    });
  return [...groups.values()].map((rows, index) => ({
    clientId: rows[0].client.id,
    clientName: rows[0].client.name,
    visitIds: rows.map((row) => row.visitId),
    visitCodes: rows.map((row) => row.visitCode),
    variantIndex: index % 4,
    message: buildEarlyPickupMessage({
      template: DEFAULT_BROADCAST_TEMPLATES[index % 4],
      name: rows[0].client.name,
      codes: rows.map((row) => row.visitCode),
      costumeCount: rows.reduce((sum, row) => sum + row.costumes.length, 0),
      closingTime: request.closingTime,
    }),
  }));
}

export function broadcastEstimate(input: {
  pending: number;
  minDelay: number;
  maxDelay: number;
  averageSendMs?: number;
  nextStepAt?: Date | null;
  now?: Date;
  running: boolean;
}): BroadcastEstimateDto {
  const now = input.now ?? new Date();
  const initial = input.nextStepAt
    ? Math.max(0, (input.nextStepAt.getTime() - now.getTime()) / 1000)
    : 0;
  const gaps = Math.max(0, input.pending - 1);
  const sending = (input.pending * (input.averageSendMs ?? 0)) / 1000;
  const minSeconds = Math.ceil(initial + gaps * input.minDelay + sending);
  const maxSeconds = Math.ceil(initial + gaps * input.maxDelay + sending);
  const expectedSeconds = Math.ceil((minSeconds + maxSeconds) / 2);
  return {
    remainingMessages: input.pending,
    minSeconds,
    maxSeconds,
    expectedSeconds,
    includesSendTime: input.averageSendMs !== undefined,
    ...(input.running && input.pending > 0
      ? {
          etaAt: new Date(now.getTime() + expectedSeconds * 1000).toISOString(),
        }
      : {}),
  };
}
