import type {
  IssueSheetOrderDto,
  IssueSheetResponseDto,
  IssueSheetVisitDto,
} from "@costumes/shared";
import type {
  Content,
  ContentText,
  TableCell,
  TDocumentDefinitions,
} from "pdfmake/interfaces";
import dayjs from "dayjs";
import { formatPhoneNumber } from "src/utils/formatters";
import { formatReturnDeadline } from "../utils/heldCostumes";

/** Плотная сетка: тонкие линии и малые отступы, чтобы на лист влезало больше позиций. */
const compactLayout = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  paddingTop: () => 1.5,
  paddingBottom: () => 1.5,
  paddingLeft: () => 4,
  paddingRight: () => 4,
};

const HEADER_FILL = "#e9ecef";
const WARNING_COLOR = "#c92a2a";

/** Целые тенге с обычным пробелом: «13 000». Шрифт PDF не содержит узких пробелов. */
export function formatMoney(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** «vydacha-2026-12-25.pdf» или «vydacha-2026-12-25_2026-12-27.pdf». */
export function issueSheetFileName(
  startDate: string,
  endDate: string,
): string {
  return startDate === endDate
    ? `vydacha-${startDate}.pdf`
    : `vydacha-${startDate}_${endDate}.pdf`;
}

function costumeLabel(order: IssueSheetOrderDto): string {
  const size =
    order.sizeLabel ??
    (order.heightFrom !== undefined && order.heightTo !== undefined
      ? `${order.heightFrom}–${order.heightTo} см`
      : order.heightFrom !== undefined
        ? `от ${order.heightFrom} см`
        : order.heightTo !== undefined
          ? `до ${order.heightTo} см`
          : undefined);
  const name = size ? `${order.costumeName} (${size})` : order.costumeName;
  return `${order.inventoryCode} · ${name}`;
}

function partsLine(order: IssueSheetOrderDto): string | undefined {
  if (order.parts.length === 0) return undefined;
  const parts = order.parts
    .map((part) => (part.qty > 1 ? `${part.name} ×${part.qty}` : part.name))
    .join(", ");
  return `Положить: ${parts}`;
}

/** Пустой квадрат для отметки «собрано». Рисуется векторно: в шрифте нет ☐. */
const checkbox: TableCell = {
  canvas: [
    { type: "rect", x: 0, y: 0.5, w: 8, h: 8, lineWidth: 0.8, lineColor: "#000" },
  ],
};

function orderRow(order: IssueSheetOrderDto): TableCell[] {
  // Одна строка: «Ребёнок — код · костюм (размер)  Положить: …»; длинный состав переносится.
  const line: ContentText[] = [
    { text: `${order.childName} — `, bold: true },
    { text: costumeLabel(order), bold: true },
  ];
  const parts = partsLine(order);
  if (parts) {
    line.push({ text: `   ${parts}`, fontSize: 7, color: "#495057" });
  }
  const lines: Content[] = [{ text: line }];
  if (order.heldBy) {
    const until = formatReturnDeadline(
      order.heldBy.endDateTime,
      order.heldBy.returnTimeUntil,
    );
    lines.push({
      text: `! у клиента до ${until}${order.heldBy.overdue ? " (просрочен)" : ""}`,
      fontSize: 7.5,
      bold: true,
      color: WARNING_COLOR,
    });
  }
  return [
    checkbox,
    { stack: lines },
    { text: formatMoney(order.rentPrice), alignment: "right" },
  ];
}

const spanned = (cell: ContentText): TableCell[] => [
  { ...cell, colSpan: 3 },
  {},
  {},
];

export function visitBlock(visit: IssueSheetVisitDto): Content {
  const body: TableCell[][] = [
    spanned({
      text: `#${visit.visitCode} · ${visit.issueTimeFrom}–${visit.issueTimeTo} · ${visit.client.name} · ${formatPhoneNumber(visit.client.phone)}`,
      bold: true,
      fillColor: HEADER_FILL,
    }),
  ];
  if (visit.notes.trim()) {
    body.push(spanned({ text: visit.notes, italics: true, fontSize: 8 }));
  }
  for (const order of visit.orders) body.push(orderRow(order));
  return {
    unbreakable: true,
    margin: [0, 0, 0, 5],
    layout: compactLayout,
    table: { widths: [12, "*", "auto"], body },
  };
}

function periodTitle(startDate: string, endDate: string): string {
  const start = dayjs(startDate).format("DD.MM.YYYY");
  return startDate === endDate
    ? start
    : `${start} – ${dayjs(endDate).format("DD.MM.YYYY")}`;
}

/**
 * Описание PDF «Сборка на выдачу». Чистая функция: рендер (pdfmake)
 * подключается отдельно и лениво, поэтому её можно тестировать без него.
 */
export function buildIssueSheetPdf(
  sheet: IssueSheetResponseDto,
  now: Date,
): TDocumentDefinitions {
  const costumes = sheet.visits.reduce(
    (sum, visit) => sum + visit.orders.length,
    0,
  );
  const content: Content[] = [
    {
      text: `Сборка на выдачу · ${periodTitle(sheet.startDate, sheet.endDate)}`,
      fontSize: 13,
      bold: true,
    },
    {
      text: `Визитов: ${sheet.visits.length} · Костюмов: ${costumes} · Сформировано ${dayjs(now).format("DD.MM.YYYY HH:mm")}`,
      fontSize: 8,
      color: "#495057",
      margin: [0, 1, 0, 8],
    },
  ];

  const multiDay = sheet.startDate !== sheet.endDate;
  let currentDate: string | null = null;
  for (const visit of sheet.visits) {
    if (multiDay && visit.startDateTime !== currentDate) {
      currentDate = visit.startDateTime;
      content.push({
        text: dayjs(currentDate).format("DD.MM.YYYY"),
        fontSize: 10,
        bold: true,
        margin: [0, 2, 0, 4],
      });
    }
    content.push(visitBlock(visit));
  }

  return {
    pageSize: "A4",
    pageOrientation: "portrait",
    pageMargins: [24, 22, 24, 30],
    defaultStyle: { fontSize: 8.5 },
    info: { title: `Сборка на выдачу ${sheet.startDate}` },
    content,
    footer: (currentPage, pageCount) => ({
      text: `${currentPage} / ${pageCount}`,
      alignment: "center",
      fontSize: 8,
      color: "#868e96",
      margin: [0, 12, 0, 0],
    }),
  };
}
