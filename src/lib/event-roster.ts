import type { Prisma } from "@prisma/client";
import { ApiError } from "./api";

export function rosterId(value: unknown, error: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 128 || value.includes("\0")) {
    throw new ApiError(error);
  }
  return value.trim();
}

type EventState = { status: "UPCOMING" | "ARCHIVED"; eventTime: Date };

// 报名、取消、替补和调队先锁同一行，再读取名单。不同赛事之间互不阻塞。
// NO KEY UPDATE 与改期、归档和删除互斥，同时允许普通读取和外键检查。
export async function lockRoster(tx: Prisma.TransactionClient, eventId: string) {
  const [event] = await tx.$queryRaw<EventState[]>`
    SELECT status, "eventTime" FROM "Event" WHERE id = ${eventId} FOR NO KEY UPDATE
  `;
  if (!event) throw new ApiError("赛事不存在", 404);
  return event;
}

export function requireOpen(event: EventState, message = "报名已截止", status = 400) {
  if (event.status !== "UPCOMING" || event.eventTime.getTime() <= Date.now()) {
    throw new ApiError(message, status);
  }
}
