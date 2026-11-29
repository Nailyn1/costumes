import type {
  CostumeCategoryRefDto,
  CostumeGenderDto,
  CostumePartDto,
} from "@costumes/shared";

export interface SelectedCostumeData {
  costumeId: number;
  name: string;
  inventoryCode?: string;
  category?: CostumeCategoryRefDto | null;
  gender?: CostumeGenderDto | null;
  heightFrom?: number | null;
  heightTo?: number | null;
  sizeLabel?: string | null;
  parts?: CostumePartDto[];
  photoCount?: number;
  coverThumbUrl?: string;
}

/** Фильтры каталога; тот же набор принимают список, поиск и поиск свободных. */
export interface CostumeCatalogFilters {
  categoryId?: number;
  gender?: CostumeGenderDto;
  /** Рост ребёнка, см. */
  height?: number;
  withoutCategory?: boolean;
}

export interface CostumeSearchAvailableFieldProps {
  value?: string | null;
  onSelect: (client: SelectedCostumeData | null) => void;
  error?: React.ReactNode;
  startDateTime: Date | string | null;
  endDateTime: Date | string | null;
  issueTimeFrom: string;
  returnTimeUntil: string;
  excludeVisitId?: number;
}

export interface SelectedCostumeCardProps {
  costume: SelectedCostumeData;
  onClearSelection: () => void;
  onUpdate: (updated: SelectedCostumeData) => void;
}

export interface CostumeCreateFormProps {
  onCreated: (costume: SelectedCostumeData) => void;
  buttonText?: string;
}

export interface CostumeSelectorProps {
  value?: string | null;
  onChange: (id: number | null) => void;
  error?: React.ReactNode;
  startDateTime: Date | string | null;
  endDateTime: Date | string | null;
  issueTimeFrom: string;
  returnTimeUntil: string;
  excludeVisitId?: number;
  selectedCostume?: SelectedCostumeData | null;
}

export interface CostuneUpdateFormProps {
  client: SelectedCostumeData;
  onSuccess: (updated: SelectedCostumeData) => void;
  onCancel: () => void;
}
