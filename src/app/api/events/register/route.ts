import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth-server";
import { ApiError, ok, fail, withErrorHandler } from "@/lib/api";
import { lockRoster, requireOpen, rosterId } from "@/lib/event-roster";
import { readJsonObject } from "@/lib/json-body";

// 与管理员操作共用赛事锁，先确定剩余名额，再写入一次。满员仍自动转替补。
export const POST = withErrorHandler(async (req: Request) => {
  const user = await requireUser();
  const body = await readJsonObject(req);
  const eventId = rosterId(body.eventId, "缺少赛事 ID");
  if (body.asSubstitute != null && typeof body.asSubstitute !== "boolean") {
    throw new ApiError("替补选项格式错误");
  }
  const requested = body.asSubstitute === true || body.squadId == null || body.squadId === ""
    ? null : rosterId(body.squadId, "无效的分队 ID");

  try {
    return ok(await prisma.$transaction(async tx => {
      const event = await lockRoster(tx, eventId);
      requireOpen(event);
      const existing = await tx.registration.findFirst({
        where: { eventId, userId: user.id, status: "REGISTERED" }, select: { id: true },
      });
      if (existing) throw new ApiError("您已报名，请先取消再重新选择");

      let squadId = requested;
      if (squadId) {
        const squad = await tx.squad.findUnique({
          where: { id: squadId },
          select: {
            eventId: true, capacity: true,
            _count: { select: { registrations: { where: { status: "REGISTERED" } } } },
          },
        });
        if (!squad) throw new ApiError("分队不存在", 404);
        if (squad.eventId !== eventId) throw new ApiError("分队不属于此赛事");
        if (squad._count.registrations >= squad.capacity) squadId = null;
      }
      requireOpen(event);
      // 每次重新报名使用新 ID，避免旧弹窗的移出/取消请求误处理新报名。
      const { id } = await tx.registration.create({
        data: { eventId, userId: user.id, squadId, isSubstitute: squadId === null },
        select: { id: true },
      });
      const fallback = requested !== null && squadId === null;
      return {
        success: !fallback,
        registrationId: id,
        isSubstitute: squadId === null,
        fellbackToSubstitute: fallback,
        message: fallback ? "该分队已满，已自动加入替补" : undefined,
      };
    }));
  } catch (e) {
    // 数据库的有效报名部分唯一索引仍是最后一道防重保障。
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return fail("您已报名，请先取消再重新选择");
    }
    throw e;
  }
});

export const DELETE = withErrorHandler(async (req: NextRequest) => {
  const user = await requireUser();
  const id = rosterId(req.nextUrl.searchParams.get("registrationId"), "缺少报名记录 ID");
  const reg = await prisma.registration.findUnique({
    where: { id }, select: { eventId: true, userId: true },
  });
  if (!reg) return fail("报名记录不存在", 404);
  if (reg.userId !== user.id && user.role !== "ADMIN") return fail("无权操作他人报名", 403);

  await prisma.$transaction(async tx => {
    const event = await lockRoster(tx, reg.eventId);
    requireOpen(event, "赛事已结束，无法取消");
    const result = await tx.registration.updateMany({
      where: { id, eventId: reg.eventId, userId: reg.userId, status: "REGISTERED" },
      data: { status: "CANCELLED" },
    });
    if (!result.count) throw new ApiError("该报名记录已被取消", 409);
  });
  return ok({ success: true });
});
