import "@typespec/http";
import "../common/errors.tsp";
import "./visits.tsp";

using Http;
namespace CostumeApp.Broadcasts;

@minValue(1)
scalar PositiveId extends int32;

enum BroadcastStatus {
  running,
  paused,
  stopped,
  finished,
}

enum BroadcastPauseReason {
  whatsapp_offline,
  send_errors,
  manual,
  uncertain_delivery,
}

/** Состояние запроса, необходимое для восстановления без слепой повторной отправки. */
enum BroadcastAttemptStatus {
  pending,
  sending,
  resolved,
  uncertain,
}

/** Переменные: {Имя}, {КодВыдачи}, {ВремяЗакрытия}; формы числа через {Костюм}, {Его}, {ЗаНим}, {ОнГотов}, {КодПодпись}. Проверка переменных — общей схемой при реализации редактора. */
@minLength(1)
@maxLength(4000)
scalar MessageTemplate extends string;

/** Ровно четыре варианта, первый основной. Порядок определяет чередование. */
model BroadcastTemplates {
  @minItems(4)
  @maxItems(4)
  variants: MessageTemplate[];
}

model BroadcastRequest {
  date: plainDate;
  @minItems(1)
  visitIds: PositiveId[];
  templates: BroadcastTemplates;
  /** Часть сообщения, не ограничение времени запуска/завершения. */
  closingTime: CostumeApp.Visits.TimeString;
}

model BroadcastCandidate {
  visitId: PositiveId;
  visitCode: CostumeApp.Costumes.VisitCode;
  issueTimeFrom: CostumeApp.Visits.TimeString;
  issueTimeTo: CostumeApp.Visits.TimeString;
  client: {
    id: PositiveId;
    name: CostumeApp.Clients.ClientName;
    phone: CostumeApp.Clients.PhoneString;
  };
  children: string[];
  costumes: {
    costumeId: PositiveId;
    inventoryCode: CostumeApp.Costumes.InventoryCode;
    name: string;
    heldBy?: CostumeApp.Visits.IssueSheetHeldBy;
  }[];
  /** Прежняя доставка достаточна, ответа не требуется. */
  hasPreviousDelivery: boolean;
  noWhatsapp: boolean;
  alreadySent: boolean;
  hasHeldCostume: boolean;
  selectable: boolean;
  defaultSelected: boolean;
}

model BroadcastCandidatesResponse {
  date: plainDate;
  items: BroadcastCandidate[];
}

model BroadcastEstimate {
  @minValue(0)
  remainingMessages: int32;
  @minValue(0)
  minSeconds: int32;
  @minValue(0)
  maxSeconds: int32;
  @minValue(0)
  expectedSeconds: int32;
  /** false до появления замеров; UI уточняет «плюс время отправки». */
  includesSendTime: boolean;
  /** На паузе отсутствует. */
  etaAt?: utcDateTime;
}

model BroadcastPreviewRecipient {
  clientId: PositiveId;
  clientName: CostumeApp.Clients.ClientName;
  visitIds: PositiveId[];
  visitCodes: CostumeApp.Costumes.VisitCode[];
  @minValue(0)
  @maxValue(3)
  variantIndex: int32;
  message: string;
}

model BroadcastPreviewResponse {
  date: plainDate;
  visitCount: int32;
  messageCount: int32;
  recipients: BroadcastPreviewRecipient[];
  estimate: BroadcastEstimate;
}

model BroadcastRecipientProgress {
  clientId: PositiveId;
  clientName: CostumeApp.Clients.ClientName;
  phone: CostumeApp.Clients.PhoneString;
  visitIds: PositiveId[];
  visitCodes: CostumeApp.Costumes.VisitCode[];
  notificationId: PositiveId;
  status: CostumeApp.Visits.NotificationStatus;
  skipReason?: CostumeApp.Visits.NotificationSkipReason;
  attemptStatus: BroadcastAttemptStatus;
  errorText?: string;
}

model BroadcastProgress {
  id: PositiveId;
  date: plainDate;
  status: BroadcastStatus;
  pausedReason?: BroadcastPauseReason;
  createdByUserId: PositiveId;
  createdAt: utcDateTime;
  startedAt: utcDateTime;
  finishedAt?: utcDateTime;
  templates: BroadcastTemplates;
  closingTime: CostumeApp.Visits.TimeString;
  total: int32;
  /** sent + delivered + read + isConfirmed. */
  sent: int32;
  skipped: int32;
  failed: int32;
  pending: int32;
  noAccount: int32;
  /** Неопределённые исходы выделены из pending, не включаются в него повторно. */
  uncertain: int32;
  estimate: BroadcastEstimate;
  recipients: BroadcastRecipientProgress[];
}

/** Payload события broadcast_progress; после reconnect состояние перечитывается через HTTP. */
model BroadcastProgressEvent {
  broadcast: BroadcastProgress;
}

/** Payload существующего notification_status_updated, totalToday приходит не во всех событиях. */
model NotificationStatusUpdatedEvent {
  notificationId: PositiveId;
  status: CostumeApp.Visits.NotificationStatus;
  totalToday?: int32;
}

@route("/broadcasts")
interface BroadcastOperation {
  @get @route("early-pickup/candidates")
  candidates(@query date: plainDate): {
    @statusCode statusCode: 200;
    @body body: BroadcastCandidatesResponse;
  } | Common.Error;

  @post @route("early-pickup/preview")
  preview(@body body: BroadcastRequest): {
    @statusCode statusCode: 200;
    @body body: BroadcastPreviewResponse;
  } | Common.Error;

  @post
  create(@body body: BroadcastRequest): {
    @statusCode statusCode: 201;
    @body body: BroadcastProgress;
  } | Common.Error;

  @get @route("active")
  active(@query date: plainDate): {
    @statusCode statusCode: 200;
    @body body: BroadcastProgress | null;
  } | Common.Error;

  @get @route("{id}")
  get(@path id: PositiveId): {
    @statusCode statusCode: 200;
    @body body: BroadcastProgress;
  } | Common.Error;

  @post @route("{id}/pause")
  pause(@path id: PositiveId): {
    @statusCode statusCode: 200;
    @body body: BroadcastProgress;
  } | Common.Error;

  @post @route("{id}/resume")
  resume(@path id: PositiveId): {
    @statusCode statusCode: 200;
    @body body: BroadcastProgress;
  } | Common.Error;

  @post @route("{id}/stop")
  stop(@path id: PositiveId): {
    @statusCode statusCode: 200;
    @body body: BroadcastProgress;
  } | Common.Error;
}
