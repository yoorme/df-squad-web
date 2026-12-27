import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { ApiError, ok, withErrorHandler } from "@/lib/api";
import { requireAdmin } from "@/lib/auth-server";
import { lockRoster, requireOpen, rosterId } from "@/lib/event-roster";
import { readJsonObject } from "@/lib/json-body";
import { prisma } from "@/lib/prisma";

const MAX_SUBSTITUTE_BATCH = 500;

export const POST = withErrorHandler(async (request: Request) => {
  await requireAdmin();
  const body = await readJsonObject(request, 256 * 1024);
  const eventId = rosterId(body.eventId, "缺少赛事 ID");
  if (!Array.isArray(body.userIds) || !body.userIds.length) throw new ApiError("请选择要加入替补池的成员");
  if (body.userIds.length > MAX_SUBSTITUTE_BATCH) {
    throw new ApiError(`每次最多添加 ${MAX_SUBSTITUTE_BATCH} 名成员`);
  }
  const userIds = [...new Set(body.userIds.map(id => rosterId(id, "无效的成员 ID")))];
  const added = await prisma.$transaction(async tx => {
    const event = await lockRoster(tx, eventId);
    const message = "报名已截止，无法添加替补";
    requireOpen(event, message, 409);
    // 固定锁定顺序，避免与禁用用户交错。只插入新报名，不改变已有分队或取消历史。
    const users = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "User" WHERE id IN (${Prisma.join(userIds)}) AND NOT disabled
      ORDER BY id FOR SHARE
    `;
    requireOpen(event, message, 409);
    if (!users.length) return 0;
    const result = await tx.registration.createMany({
      data: users.map(({ id }) => ({ eventId, userId: id, squadId: null, isSubstitute: true })),
      skipDuplicates: true,
    });
    return result.count;
  });
  return ok({ added, skipped: userIds.length - added });
});

// 条件更新保证移出请求只取消本场仍在替补池的有效报名。
export const DELETE = withErrorHandler(async (request: NextRequest) => {
  await requireAdmin();
  const eventId = rosterId(request.nextUrl.searchParams.get("eventId"), "缺少赛事 ID");
  const registrationId = rosterId(request.nextUrl.searchParams.get("registrationId"), "缺少报名记录 ID");
  await prisma.$transaction(async tx => {
    const event = await lockRoster(tx, eventId);
    requireOpen(event, "报名已截止，无法移出替补", 409);
    const result = await tx.registration.updateMany({
      where: { id: registrationId, eventId, status: "REGISTERED", isSubstitute: true, squadId: null },
      data: { status: "CANCELLED" },
    });
    if (!result.count) throw new ApiError("该成员已不在替补池，请刷新后重试", 409);
  });
  return ok({ removed: 1 });
});
