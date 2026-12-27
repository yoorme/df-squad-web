import type { NextRequest } from "next/server";
import { ApiError, ok, withErrorHandler } from "@/lib/api";
import { requireAdmin, requireUser } from "@/lib/auth-server";
import { readJsonObject } from "@/lib/json-body";
import { listPage } from "@/lib/list-page";
import { autoPollTitle } from "@/lib/poll-input";
import { pollDetail, pollPage } from "@/lib/poll-queries";
import { parseChoices, parsePoll, pollId } from "@/lib/poll-validation";
import { prisma } from "@/lib/prisma";

// 新客户端编辑时携带加载时的标题与候选 ID。服务端在行锁内比对，
// 避免旧编辑页覆盖其他管理员刚新增的候选及其选票；旧客户端不带该字段仍可编辑。
function parseExpected(value: unknown) {
  if (value === undefined || value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError("无效的编辑版本");
  }
  const { title, optionIds } = value as Record<string, unknown>;
  if (typeof title !== "string" || [...title].length > 80) {
    throw new ApiError("无效的编辑版本");
  }
  if (!Array.isArray(optionIds)) throw new ApiError("无效的编辑版本");
  const ids = parseChoices(optionIds);
  if (ids.length !== optionIds.length) throw new ApiError("无效的编辑版本");
  return { title, optionIds: ids };
}

export const GET = withErrorHandler(async (req: NextRequest) => {
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";
  const params = new URLSearchParams(req.nextUrl.searchParams);
  if (params.has("id")) {
    return ok(await pollDetail(prisma, pollId(params.get("id")), user.id, isAdmin));
  }
  const closed = params.get("closed") ?? "false";
  if (closed !== "true" && closed !== "false") throw new ApiError("无效的统计状态");
  const archived = params.get("archived") ?? "false";
  if (archived !== "true" && archived !== "false") throw new ApiError("无效的归档筛选");
  if (archived === "true" && !isAdmin) throw new ApiError("需要管理员权限", 403);
  if (!params.has("page")) params.set("page", "1");
  return ok(await pollPage(user.id, archived === "true", closed === "true", listPage(params)!));
});

export const POST = withErrorHandler(async (req: Request) => {
  const { id: uid } = await requireAdmin();
  const { title, slots } = parsePoll(await readJsonObject(req));
  return ok(await prisma.$transaction(async tx => {
    const { id } = await tx.timePoll.create({
      data: { title, createdById: uid, options: { createMany: { data: slots.map(slot => ({ slot })) } } },
      select: { id: true },
    });
    return pollDetail(tx, id, uid, true);
  }));
});

// 一次提交是一张完整选票。与结束、归档和编辑共用行锁，仅写入变化的选项。
export const PUT = withErrorHandler(async (req: Request) => {
  const user = await requireUser();
  const uid = user.id;
  const body = await readJsonObject(req);
  const id = pollId(body.id);
  const choices = new Set(parseChoices(body.optionIds));
  return ok(await prisma.$transaction(async tx => {
    const [poll] = await tx.$queryRaw<{ closedAt: Date | null; isArchived: boolean }[]>`
      SELECT "closedAt", "isArchived" FROM "TimePoll" WHERE id = ${id} FOR UPDATE
    `;
    if (!poll) throw new ApiError("时间统计不存在", 404);
    if (poll.isArchived) throw new ApiError("时间统计已归档，无法投票", 409);
    if (poll.closedAt) throw new ApiError("投票已结束，请刷新查看结果", 409);
    const options = await tx.$queryRaw<{ id: string; selected: boolean }[]>`
      SELECT o.id, (v."userId" IS NOT NULL) AS selected
      FROM "TimePollOption" o LEFT JOIN "TimeVote" v ON v."optionId" = o.id AND v."userId" = ${uid}
      WHERE o."pollId" = ${id}
    `;
    const added: { optionId: string; userId: string }[] = [];
    const removed: string[] = [];
    for (const option of options) {
      const chosen = choices.delete(option.id);
      if (chosen && !option.selected) added.push({ optionId: option.id, userId: uid });
      if (!chosen && option.selected) removed.push(option.id);
    }
    if (choices.size) throw new ApiError("候选时刻已变更，请刷新后重新选择");
    if (removed.length) await tx.timeVote.deleteMany({ where: { userId: uid, optionId: { in: removed } } });
    if (added.length) await tx.timeVote.createMany({ data: added });
    return pollDetail(tx, id, uid, user.role === "ADMIN");
  }));
});

export const PATCH = withErrorHandler(async (req: Request) => {
  const { id: uid } = await requireAdmin();
  const body = await readJsonObject(req);
  const id = pollId(body.id);
  const edit = body.options !== undefined || body.title !== undefined;
  const expected = parseExpected(body.expected);
  const archived = body.archived;
  if (Number(edit) + Number(archived !== undefined) + Number(body.closed !== undefined) !== 1 ||
      (expected !== null && !edit) ||
      (archived !== undefined && typeof archived !== "boolean") ||
      (body.closed !== undefined && body.closed !== true)) {
    throw new ApiError("请一次执行一项编辑、归档、恢复或结束操作");
  }

  return ok(await prisma.$transaction(async tx => {
    const [poll] = await tx.$queryRaw<{ title: string; isArchived: boolean; closedAt: Date | null }[]>`
      SELECT title, "isArchived", "closedAt" FROM "TimePoll" WHERE id = ${id} FOR UPDATE
    `;
    if (!poll) throw new ApiError("时间统计不存在", 404);
    if (edit) {
      const existing = await tx.timePollOption.findMany({
        where: { pollId: id }, select: { id: true, slot: true },
      });
      if (expected) {
        const expectedIds = new Set(expected.optionIds);
        if (expected.title !== poll.title || existing.length !== expectedIds.size ||
            existing.some(option => !expectedIds.has(option.id))) {
          throw new ApiError("时间统计已被其他管理员修改，请刷新后重试", 409);
        }
      }
      const existingSlots = new Set(existing.map(option => option.slot));
      const oldAutoTitle = autoPollTitle([...existingSlots]);
      const rawTitle = body.title === undefined ? poll.title :
        typeof body.title === "string" ? body.title.trim() : body.title;
      const titleInput = poll.title === oldAutoTitle && rawTitle === oldAutoTitle ? "" : rawTitle;
      const { title, slots } = parsePoll({ title: titleInput, options: body.options }, new Date(), existingSlots);
      const nextSlots = new Set(slots);
      const removeIds = existing.filter(option => !nextSlots.has(option.slot)).map(option => option.id);
      if (removeIds.length) {
        await tx.timePollOption.deleteMany({ where: { pollId: id, id: { in: removeIds } } });
      }
      const created = slots.filter(slot => !existingSlots.has(slot)).map(slot => ({ pollId: id, slot }));
      if (created.length) await tx.timePollOption.createMany({ data: created });
      if (title !== poll.title) await tx.timePoll.update({ where: { id }, data: { title } });
    } else if (typeof archived === "boolean") {
      if (poll.isArchived !== archived) await tx.timePoll.update({ where: { id }, data: { isArchived: archived } });
    } else if (!poll.closedAt) {
      await tx.timePoll.update({ where: { id }, data: { closedAt: new Date() } });
    }
    return pollDetail(tx, id, uid, true);
  }));
});

export const DELETE = withErrorHandler(async (req: NextRequest) => {
  await requireAdmin();
  const id = pollId(req.nextUrl.searchParams.get("id"));
  const { count } = await prisma.timePoll.deleteMany({ where: { id } });
  if (!count) throw new ApiError("时间统计不存在", 404);
  return ok({ success: true });
});
