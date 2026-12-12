import type { IssueSheetResponseDto } from "@costumes/shared";
import { Button } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconFileTypePdf } from "@tabler/icons-react";
import { useState } from "react";

interface IssueSheetPdfButtonProps {
  sheet: IssueSheetResponseDto | undefined;
  /** Короткая подпись для телефона. */
  compact?: boolean;
}

/** «PDF на сборку»: неактивна, пока данные не загрузились или визитов нет. */
export function IssueSheetPdfButton({
  sheet,
  compact = false,
}: IssueSheetPdfButtonProps) {
  const [loading, setLoading] = useState(false);
  const disabled = !sheet || sheet.visits.length === 0;

  const handleClick = async () => {
    if (!sheet) return;
    setLoading(true);
    try {
      const { downloadIssueSheetPdf } = await import(
        "./downloadIssueSheetPdf"
      );
      await downloadIssueSheetPdf(sheet);
    } catch {
      notifications.show({
        title: "Не удалось создать PDF",
        message: "Попробуйте ещё раз",
        color: "red",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      variant="light"
      size={compact ? "sm" : "md"}
      aria-label="PDF на сборку"
      leftSection={<IconFileTypePdf size={18} />}
      disabled={disabled}
      loading={loading}
      onClick={handleClick}
    >
      {compact ? "PDF" : "PDF на сборку"}
    </Button>
  );
}
