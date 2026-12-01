export type PermitKind = "visitor" | "vendor";

export type PermitStatus = "scheduled" | "parked" | "departed" | "overdue" | "canceled";

export type PermitAction = "enter" | "exit" | "cancel";

export type Space = {
  id: string;
  code: string;
  area: string;
  notes: string;
  disabled: boolean;
};

export type Permit = {
  id: string;
  plate: string;
  visitor: string;
  kind: PermitKind;
  host: string;
  purpose: string;
  startAt: number;
  endAt: number;
  spaceId: string;
  spaceCode: string;
  enteredAt: number | null;
  exitedAt: number | null;
  canceledAt: number | null;
};

export type BoardData = {
  version: 1;
  spaces: Space[];
  permits: Permit[];
};

export type SpaceInput = Omit<Space, "id">;

export type PermitInput = Pick<
  Permit,
  "plate" | "visitor" | "kind" | "host" | "purpose" | "startAt" | "endAt" | "spaceId"
>;

export type PermitFilters = {
  date?: string;
  kind?: PermitKind | "";
  spaceId?: string;
  plate?: string;
  status?: PermitStatus | "";
};

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
