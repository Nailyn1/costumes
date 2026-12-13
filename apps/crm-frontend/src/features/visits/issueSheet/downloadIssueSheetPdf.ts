import type { IssueSheetResponseDto } from "@costumes/shared";
import { buildIssueSheetPdf, issueSheetFileName } from "./buildIssueSheetPdf";

/**
 * Собирает и скачивает PDF. `pdfmake` с шрифтом (~1 МБ) подгружается только
 * здесь, по нажатию кнопки, чтобы не раздувать основной бандл.
 */
export async function downloadIssueSheetPdf(
  sheet: IssueSheetResponseDto,
  now: Date = new Date(),
): Promise<void> {
  const [pdfMakeModule, vfsModule] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  // UMD-сборка pdfmake: в зависимости от интеропа API лежит в `default` или в самом модуле.
  const pdfMake = (pdfMakeModule.default ??
    pdfMakeModule) as typeof pdfMakeModule.default;
  const vfs = vfsModule.default as Record<string, string> | undefined;
  if (vfs) pdfMake.addVirtualFileSystem(vfs);

  const pdf = pdfMake.createPdf(buildIssueSheetPdf(sheet, now));
  await pdf.download(issueSheetFileName(sheet.startDate, sheet.endDate));
}
