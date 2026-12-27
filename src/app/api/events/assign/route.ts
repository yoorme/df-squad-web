import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-server";
import { ApiError, ok, withErrorHandler } from "@/lib/api";
import { readJsonObject } from "@/lib/json-body";
import { lockRoster, rosterId } from "@/lib/event-roster";

const MAX_ASSIGN_BATCH = 1000;

function parseMove(move: unknown) {
  if (!move || typeof move !== "object" || Array.isArray(move)) throw new ApiError("无效的调队记录");
  const { registrationId, targetSquadId } = move as Record<string, unknown>;
  return {
    registrationId: rosterId(registrationId, "缺少报名记录 ID"),
    targetSquadId: targetSquadId === null ? null : rosterId(targetSquadId, "请指定目标分队或替补池"),
  };
}

// 旧版单条与新版批量接口共用最终容量校验。允许两支满员分队互换成员。
export const PATCH = withErrorHandler(async (req: Request) => {
  await requireAdmin();
  const body = await readJsonObject(req, 256 * 1024);
  const rawMoves = body.moves;
  const batch = rawMoves !== undefined;
  if (batch && !Array.isArray(rawMoves)) throw new ApiError("无效的调队列表");
  if (Array.isArray(rawMoves) && rawMoves.length > MAX_ASSIGN_BATCH) {
    throw new ApiError(`每次最多调整 ${MAX_ASSIGN_BATCH} 条报名`);
  }
  const moves = (Array.isArray(rawMoves) ? rawMoves : [body]).map(parseMove);
  if (new Set(moves.map(m => m.registrationId)).size !== moves.length) {
    throw new ApiError("同一报名只能指定一个目标分队");
  }
  const unchanged = { success: true, unchanged: true };
  const eventId = batch
    ? rosterId(body.eventId, "缺少赛事 ID")
    : (await prisma.registration.findUnique({
        where: { id: moves[0].registrationId }, select: { eventId: true },
      }))?.eventId;
  if (!eventId) throw new ApiError("报名记录不存在");
  if (!moves.length) return ok(unchanged);

  return ok(await prisma.$transaction(async tx => {
    await lockRoster(tx, eventId);
    const squads = await tx.squad.findMany({ where: { eventId }, select: { id: true, capacity: true } });
    const registrations = await tx.registration.findMany({
      where: { eventId, status: "REGISTERED" },
      select: { id: true, squadId: true },
    });
    const capacity = new Map(squads.map(s => [s.id, s.capacity]));
    const positions = new Map(registrations.map(r => [r.id, r.squadId]));
    const changes = moves.filter(({ registrationId, targetSquadId }) => {
      if (!positions.has(registrationId)) throw new ApiError("报名已取消或不属于该赛事，请刷新名单");
      if (targetSquadId !== null && !capacity.has(targetSquadId)) {
        throw new ApiError("目标分队不存在或不属于该赛事");
      }
      return positions.get(registrationId) !== targetSquadId;
    });
    if (!changes.length) return unchanged;

    for (const move of changes) positions.set(move.registrationId, move.targetSquadId);
    for (const target of positions.values()) {
      if (target === null) continue;
      const free = capacity.get(target) ?? 0;
      if (free < 1) throw new ApiError(batch ? "存在超员分队，未保存。请调整分队人数后重试" : "目标分队已满员");
      capacity.set(target, free - 1);
    }

    // 一个语句完成整批调队，写入条数不一致时回滚整个事务。
    const values = Prisma.join(changes.map(m => Prisma.sql`(${m.registrationId}::text, ${m.targetSquadId}::text)`));
    const count = await tx.$executeRaw`
      UPDATE "Registration" r
      SET "squadId" = m.target, "isSubstitute" = (m.target IS NULL)
      FROM (VALUES ${values}) AS m(id, target)
      WHERE r.id = m.id AND r."eventId" = ${eventId} AND r.status = 'REGISTERED'
    `;
    if (count !== changes.length) throw new ApiError("名单已变动，请刷新后重试", 409);
    return batch ? { success: true, updated: count } : { success: true };
  }));
});
