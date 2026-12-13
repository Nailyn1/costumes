import type { z } from "zod";
import { schemas } from "./schemas.js";

export const BroadcastRequestSchema = schemas.Broadcasts_BroadcastRequest;
export type BroadcastRequestDto = z.infer<typeof BroadcastRequestSchema>;
export const BroadcastDateQuerySchema =
  schemas.Broadcasts_BroadcastRequest.pick({ date: true });
export type BroadcastDateQueryDto = z.infer<typeof BroadcastDateQuerySchema>;
export const BroadcastSettingsSchema = schemas.Broadcasts_BroadcastRequest.pick(
  { closingTime: true },
);
export type BroadcastSettingsDto = z.infer<typeof BroadcastSettingsSchema>;

export const BroadcastTemplatesSchema = schemas.Broadcasts_BroadcastTemplates;
export type BroadcastTemplatesDto = z.infer<typeof BroadcastTemplatesSchema>;

export const BroadcastCandidateSchema = schemas.Broadcasts_BroadcastCandidate;
export type BroadcastCandidateDto = z.infer<typeof BroadcastCandidateSchema>;

export const BroadcastCandidatesResponseSchema =
  schemas.Broadcasts_BroadcastCandidatesResponse;
export type BroadcastCandidatesResponseDto = z.infer<
  typeof BroadcastCandidatesResponseSchema
>;

export const BroadcastEstimateSchema = schemas.Broadcasts_BroadcastEstimate;
export type BroadcastEstimateDto = z.infer<typeof BroadcastEstimateSchema>;

export const BroadcastPreviewRecipientSchema =
  schemas.Broadcasts_BroadcastPreviewRecipient;
export type BroadcastPreviewRecipientDto = z.infer<
  typeof BroadcastPreviewRecipientSchema
>;

export const BroadcastPreviewResponseSchema =
  schemas.Broadcasts_BroadcastPreviewResponse;
export type BroadcastPreviewResponseDto = z.infer<
  typeof BroadcastPreviewResponseSchema
>;

export const BroadcastRecipientProgressSchema =
  schemas.Broadcasts_BroadcastRecipientProgress;
export type BroadcastRecipientProgressDto = z.infer<
  typeof BroadcastRecipientProgressSchema
>;

export const BroadcastProgressSchema = schemas.Broadcasts_BroadcastProgress;
export type BroadcastProgressDto = z.infer<typeof BroadcastProgressSchema>;

export const BroadcastProgressEventSchema =
  schemas.Broadcasts_BroadcastProgressEvent;
export type BroadcastProgressEventDto = z.infer<
  typeof BroadcastProgressEventSchema
>;

export const NotificationStatusUpdatedEventSchema =
  schemas.Broadcasts_NotificationStatusUpdatedEvent;
export type NotificationStatusUpdatedEventDto = z.infer<
  typeof NotificationStatusUpdatedEventSchema
>;

export const BroadcastStatusSchema = schemas.Broadcasts_BroadcastStatus;
export type BroadcastStatusDto = z.infer<typeof BroadcastStatusSchema>;

export const BroadcastPauseReasonSchema =
  schemas.Broadcasts_BroadcastPauseReason;
export type BroadcastPauseReasonDto = z.infer<
  typeof BroadcastPauseReasonSchema
>;

export const BroadcastAttemptStatusSchema =
  schemas.Broadcasts_BroadcastAttemptStatus;
export type BroadcastAttemptStatusDto = z.infer<
  typeof BroadcastAttemptStatusSchema
>;
