import {
  CreateVisitRequestSchema,
  CreateVisitResponseSchema,
  QuickIssueVisitRequestSchema,
  OrdersNotWrittenResponseSchema,
  VisitCancelRequestSchema,
  VisitCompleteReturnRequestSchema,
  VisitIssueRequestSchema,
  VisitSettlementRequestSchema,
  UpdateReservedVisitRequestSchema,
  AddAndIssueVisitRequestSchema,
  IssueSheetQuerySchema,
} from '@costumes/shared';
import { createZodDto } from '../../common/zod-dto';
import { z } from 'zod';

export const MarkDepositReturnedSchema = z
  .object({
    notes: z.string().optional(),
  })
  .strict();
export class CreateVisitRequest extends createZodDto(
  CreateVisitRequestSchema,
) {}
export class CreateVisitResponse extends createZodDto(
  CreateVisitResponseSchema,
) {}
export class QuickIssueVisitRequest extends createZodDto(
  QuickIssueVisitRequestSchema,
) {}
export class UpdateReservedVisitRequest extends createZodDto(
  UpdateReservedVisitRequestSchema,
) {}
export class AddAndIssueVisitRequest extends createZodDto(
  AddAndIssueVisitRequestSchema,
) {}

export class OrdersNotWrittenResponse extends createZodDto(
  OrdersNotWrittenResponseSchema,
) {}

export class VisitIssueRequest extends createZodDto(VisitIssueRequestSchema) {}
export class MarkDepositReturnedRequest extends createZodDto(
  MarkDepositReturnedSchema,
) {}
export class CompleteReturnRequest extends createZodDto(
  VisitCompleteReturnRequestSchema,
) {}

export class VisitCancelRequest extends createZodDto(
  VisitCancelRequestSchema,
) {}

export class VisitSettlementRequest extends createZodDto(
  VisitSettlementRequestSchema,
) {}

export class IssueSheetQuery extends createZodDto(IssueSheetQuerySchema) {}
