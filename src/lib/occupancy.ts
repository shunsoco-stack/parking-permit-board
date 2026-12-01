import { jstDate, jstDayBounds, MINUTE } from "./dates";
import { getPermitStatus, isParked, overlaps } from "./permits";
import type { BoardData, Permit, Space } from "./types";

export type SpaceState = "available" | "reserved" | "parked" | "overdue" | "disabled";

export type SpaceOccupancy = {
  space: Space;
  state: SpaceState;
  permit: Permit | null;
};

const SOON_WINDOW = 30 * MINUTE;

export function getBoardOverview(data: BoardData, now: number) {
  const open = data.permits.filter(
    (permit) => permit.exitedAt === null && permit.canceledAt === null,
  );
  const bounds = jstDayBounds(jstDate(now));

  const today = open
    .filter((permit) => bounds && overlaps(permit.startAt, permit.endAt, bounds.start, bounds.end))
    .sort((first, second) => first.startAt - second.startAt);
  const soon = open
    .filter(
      (permit) => permit.startAt <= now && permit.endAt > now && permit.endAt <= now + SOON_WINDOW,
    )
    .sort((first, second) => first.endAt - second.endAt);
  const overdue = open
    .filter((permit) => permit.endAt <= now)
    .sort((first, second) => first.endAt - second.endAt);

  const spaces: SpaceOccupancy[] = data.spaces.map((space) => {
    const parked = open.find((permit) => permit.spaceId === space.id && isParked(permit));
    if (space.disabled) return { space, state: "disabled", permit: parked ?? null };
    if (parked) {
      return {
        space,
        state: getPermitStatus(parked, now) === "overdue" ? "overdue" : "parked",
        permit: parked,
      };
    }
    const reserved = open.find(
      (permit) => permit.spaceId === space.id && permit.startAt <= now && now < permit.endAt,
    );
    return reserved
      ? { space, state: "reserved", permit: reserved }
      : { space, state: "available", permit: null };
  });

  const available = spaces.filter(({ state }) => state === "available").map(({ space }) => space);
  const disabled = data.spaces.filter((space) => space.disabled);
  return { today, soon, overdue, available, disabled, spaces };
}
