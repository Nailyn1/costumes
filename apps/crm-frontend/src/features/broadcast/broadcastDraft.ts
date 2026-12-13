import type {
  BroadcastCandidateDto,
  BroadcastSettingsDto,
} from "@costumes/shared";
import { create } from "zustand";

export interface BroadcastDraft {
  settings: BroadcastSettingsDto;
  selected: Record<number, boolean>;
}
const emptyDraft = (): BroadcastDraft => ({
  settings: {
    closingTime: "",
  },
  selected: {},
});

export const useBroadcastDrafts = create<{
  drafts: Record<string, BroadcastDraft>;
  update: (date: string, patch: Partial<BroadcastDraft>) => void;
}>((set) => ({
  drafts: {},
  update: (date, patch) =>
    set((state) => ({
      drafts: {
        ...state.drafts,
        [date]: { ...(state.drafts[date] ?? emptyDraft()), ...patch },
      },
    })),
}));
export const DEFAULT_BROADCAST_DRAFT = emptyDraft();

export function filterBroadcastCandidates(
  rows: BroadcastCandidateDto[],
  search: string,
  selected: Record<number, boolean>,
  onlySelected: boolean,
) {
  const words = search
    .toLocaleLowerCase("ru")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return rows.filter((row) => {
    if (onlySelected && !selected[row.visitId]) return false;
    const text = [
      row.visitCode,
      row.client.name,
      row.client.phone,
      row.client.phone.replace(/\D/g, ""),
      ...row.children,
      ...row.costumes.flatMap((costume) => [
        costume.name,
        costume.inventoryCode,
      ]),
    ]
      .join(" ")
      .toLocaleLowerCase("ru");
    return words.every((word) => text.includes(word));
  });
}

export function mergeDefaultSelection(
  rows: BroadcastCandidateDto[],
  previous: Record<number, boolean>,
) {
  return Object.fromEntries(
    rows.map((row) => [
      row.visitId,
      row.selectable && (previous[row.visitId] ?? row.defaultSelected),
    ]),
  );
}
