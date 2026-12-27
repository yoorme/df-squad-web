import { listPage, pageResult } from "@/lib/list-page";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser, requireAdmin } from "@/lib/auth-server";
import { ok, fail, withErrorHandler } from "@/lib/api";
import { calculateSquadCount, isValidSquadCount, buildEventTitle } from "@/lib/constants";
import { autoArchiveExpiredEvents } from "@/lib/event-auto-archive";
import { parseEventTimeLocal } from "@/lib/event-time";
import { pushNewEvent } from "@/lib/push";

type EventTag = { id: string; name: string; sortOrder: number; disabled: boolean };
type EventMember = {
  id: string;
  username: string;
  nickname: string;
  abilities: (EventTag & { category: string })[];
  duties: EventTag[];
};
type DetailRegistration = {
  id: string;
  squadId: string | null;
  isSubstitute: boolean;
  createdAt: string;
  user: EventMember;
};
type DetailSquad = {
  id: string;
  index: number;
  capacity: number;
  nature: EventTag;
  registrations: DetailRegistration[];
};
type EventDetailRow = {
  id: string;
  title: string;
  eventTime: Date;
  status: string;
  requiredCount: number;
  format: string | null;
  createdAt: Date;
  customName: string | null;
  opponent: string | null;
  nature: EventTag;
  name: EventTag | null;
  map: EventTag | null;
  squads: DetailSquad[];
  substitutes: DetailRegistration[];
  myRegistration: { squadId: string | null; isSubstitute: boolean } | null;
};

// 获取赛事列表
export const GET = withErrorHandler(async (req: NextRequest) => {
  const user = await requireUser();
  const url = req.nextUrl;
  const rawStatus = url.searchParams.get("status") || "UPCOMING";
  if (rawStatus !== "UPCOMING" && rawStatus !== "ARCHIVED" && rawStatus !== "ALL") {
    return fail("无效的 status 参数");
  }
  const status = rawStatus; // UPCOMING | ARCHIVED | ALL
  const id = url.searchParams.get("id"); // 指定赛事 ID → 单个详情

  // 过期赛事自动归档：赛事开始时间已过的 UPCOMING → ARCHIVED
  // （懒更新，无需定时任务；保证"已结束"里能看到历史赛事）
  await autoArchiveExpiredEvents();

  // 单个赛事详情：只查一条，避免拉全量
  if (id) {
    // 单条语句同时读取赛事、分队、替补和本人报名。PostgreSQL 的语句快照
    // 保证调队提交恰好发生在查询期间时，各部分仍来自同一个时刻，
    // 也避免 Prisma 嵌套 include 拆成多条语句后出现半新半旧的名单。
    const [event] = await prisma.$queryRaw<EventDetailRow[]>`
      WITH members AS MATERIALIZED (
        SELECT r.id, r."squadId", r."isSubstitute", r."createdAt", r."userId",
               json_build_object(
                 'id', u.id, 'username', u.username, 'nickname', u.nickname,
                 'abilities', COALESCE((
                   SELECT json_agg(json_build_object(
                     'id', a.id, 'name', a.name, 'category', a.category,
                     'sortOrder', a."sortOrder", 'disabled', a.disabled
                   ) ORDER BY a."sortOrder", a.id)
                   FROM "UserAbility" ua JOIN "Ability" a ON a.id = ua."abilityId"
                   WHERE ua."userId" = u.id
                 ), '[]'::json),
                 'duties', COALESCE((
                   SELECT json_agg(json_build_object(
                     'id', d.id, 'name', d.name, 'sortOrder', d."sortOrder", 'disabled', d.disabled
                   ) ORDER BY d."sortOrder", d.id)
                   FROM "UserDuty" ud JOIN "Duty" d ON d.id = ud."dutyId"
                   WHERE ud."userId" = u.id
                 ), '[]'::json)
               ) AS "user"
        FROM "Registration" r JOIN "User" u ON u.id = r."userId"
        WHERE r."eventId" = ${id} AND r.status = 'REGISTERED'
      )
      SELECT e.id, e.title, e."eventTime", e.status, e."requiredCount", e.format, e."createdAt",
             e."customName", e.opponent,
             json_build_object(
               'id', n.id, 'name', n.name, 'sortOrder', n."sortOrder", 'disabled', n.disabled
             ) AS nature,
             CASE WHEN en.id IS NULL THEN NULL ELSE json_build_object(
               'id', en.id, 'name', en.name, 'sortOrder', en."sortOrder", 'disabled', en.disabled
             ) END AS name,
             CASE WHEN em.id IS NULL THEN NULL ELSE json_build_object(
               'id', em.id, 'name', em.name, 'sortOrder', em."sortOrder", 'disabled', em.disabled
             ) END AS map,
             COALESCE((
               SELECT json_agg(json_build_object(
                 'id', s.id, 'index', s.index, 'capacity', s.capacity,
                 'nature', json_build_object(
                   'id', sn.id, 'name', sn.name, 'sortOrder', sn."sortOrder", 'disabled', sn.disabled
                 ),
                 'registrations', COALESCE((
                   SELECT json_agg(json_build_object(
                     'id', m.id, 'squadId', m."squadId", 'isSubstitute', m."isSubstitute",
                     'createdAt', m."createdAt", 'user', m."user"
                   ) ORDER BY m."createdAt", m.id)
                   FROM members m WHERE m."squadId" = s.id
                 ), '[]'::json)
               ) ORDER BY s.index)
               FROM "Squad" s JOIN "SquadNature" sn ON sn.id = s."natureId"
               WHERE s."eventId" = e.id
             ), '[]'::json) AS squads,
             COALESCE((
               SELECT json_agg(json_build_object(
                 'id', m.id, 'squadId', m."squadId", 'isSubstitute', m."isSubstitute",
                 'createdAt', m."createdAt", 'user', m."user"
               ) ORDER BY m."createdAt", m.id)
               FROM members m WHERE m."squadId" IS NULL
             ), '[]'::json) AS substitutes,
             (
               SELECT json_build_object('squadId', m."squadId", 'isSubstitute', m."isSubstitute")
               FROM members m WHERE m."userId" = ${user.id}
               ORDER BY m."createdAt" DESC, m.id DESC LIMIT 1
             ) AS "myRegistration"
      FROM "Event" e
      JOIN "EventNature" n ON n.id = e."natureId"
      LEFT JOIN "EventName" en ON en.id = e."nameId"
      LEFT JOIN "EventMap" em ON em.id = e."mapId"
      WHERE e.id = ${id}
    `;
    if (!event) return fail("赛事不存在", 404);

    // 标记已读（幂等），用于导航红点消除
    await prisma.eventRead
      .upsert({
        where: { userId_eventId: { userId: user.id, eventId: event.id } },
        create: { userId: user.id, eventId: event.id },
        update: {},
      })
      .catch(() => {});

    return ok(serializeEventDetail(event));
  }

  // 列表模式：精简字段（不拉 members 详情，仅返回计数）
  const where: Prisma.EventWhereInput = status === "ALL" ? {} : { status };
  const month = url.searchParams.get("month");
  if (month !== null) {
    if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return fail("无效的月份");
    // 北京时间每月 1 日零时至次月 1 日零时，右侧开区间。
    const [year, number] = month.split("-").map(Number);
    const boundary = (index: number) => new Date(Date.UTC(year, index, 1, -8));
    where.eventTime = { gte: boundary(number - 1), lt: boundary(number) };
  }
  const page = listPage(req.nextUrl.searchParams);
  // 列表的人数、我的报名和已读状态同样需要同一快照，避免调队或报名提交
  // 恰好落在多条查询之间时返回互相矛盾的数据。
  const { events, myRegistrations, myReads } = await prisma.$transaction(async tx => {
    const events = await tx.event.findMany({
      where,
      ...page,
      // 网页和新版 App 显式请求升序，保留旧客户端和轮询的默认顺序。
      orderBy: [{ eventTime: status === "UPCOMING" && url.searchParams.get("order") === "soonest" ? "asc" : "desc" }, { id: "desc" }],
      include: {
        nature: true,
        name: true,
        map: true,
        squads: {
          orderBy: { index: "asc" },
          include: {
            nature: true,
            _count: { select: { registrations: { where: { status: "REGISTERED" } } } },
          },
        },
        _count: {
          select: {
            registrations: { where: { status: "REGISTERED", squadId: null } },
          },
        },
      },
    });

    // 一次性查询我的所有报名和已读赛事（避免 N+1）。
    const eventIds = events.map((e) => e.id);
    if (!eventIds.length) return { events, myRegistrations: [], myReads: [] };
    const myRegistrations = await tx.registration.findMany({
      where: { userId: user.id, status: "REGISTERED", eventId: { in: eventIds } },
      select: { eventId: true, squadId: true, isSubstitute: true },
    });
    const myReads = await tx.eventRead.findMany({
      where: { userId: user.id, eventId: { in: eventIds } },
      select: { eventId: true },
    });
    return { events, myRegistrations, myReads };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const myRegMap = new Map(myRegistrations.map((r) => [r.eventId, r]));
  const myReadSet = new Set(myReads.map((r) => r.eventId));

  const rows = events.map((e) => ({
    id: e.id,
    title: e.title,
    eventTime: e.eventTime,
    status: e.status,
    requiredCount: e.requiredCount,
    format: e.format,
    nature: e.nature,
    name: e.name,
    customName: e.customName,
    opponent: e.opponent,
    map: e.map,
    createdAt: e.createdAt,
    isRead: myReadSet.has(e.id),
    squads: e.squads.map((s) => ({
      id: s.id,
      index: s.index,
      capacity: s.capacity,
      nature: s.nature,
      registeredCount: s._count.registrations,
    })),
    totalRegistered: e.squads.reduce((sum, s) => sum + s._count.registrations, 0),
    totalSubstitutes: e._count.registrations,
    myRegistration: myRegMap.get(e.id) || null,
  }));
  return ok(page ? pageResult(rows) : rows);
});

// 序列化单个赛事详情（含 members + version）
function serializeEventDetail(e: EventDetailRow) {
  const allRegs = [
    ...e.squads.flatMap((s) => s.registrations),
    ...e.substitutes,
  ];
  const version = allRegs
    .map((r) => `${r.id}:${r.squadId ?? "sub"}:${new Date(r.createdAt).getTime()}`)
    .sort()
    .join("|");

  return {
    id: e.id,
    title: e.title,
    eventTime: e.eventTime,
    status: e.status,
    requiredCount: e.requiredCount,
    format: e.format,
    nature: e.nature,
    name: e.name,
    customName: e.customName,
    opponent: e.opponent,
    map: e.map,
    createdAt: e.createdAt,
    version,
    squads: e.squads.map((s) => ({
      id: s.id,
      index: s.index,
      capacity: s.capacity,
      nature: s.nature,
      registeredCount: s.registrations.length,
      members: s.registrations.map((r) => ({
        registrationId: r.id,
        userId: r.user.id,
        username: r.user.username,
        nickname: r.user.nickname,
        abilities: r.user.abilities,
        duties: r.user.duties,
      })),
    })),
    substitutes: e.substitutes.map((r) => ({
      registrationId: r.id,
      userId: r.user.id,
      username: r.user.username,
      nickname: r.user.nickname,
      abilities: r.user.abilities,
      duties: r.user.duties,
    })),
    totalRegistered: e.squads.reduce((sum, s) => sum + s.registrations.length, 0),
    totalSubstitutes: e.substitutes.length,
    myRegistration: e.myRegistration,
  };
}

// 创建赛事（管理员）
export const POST = withErrorHandler(async (req: NextRequest) => {
  const user = await requireAdmin();
  const body = await req.json();
  const { eventTime, natureId, nameId, customName, mapId, opponent, requiredCount, squadNatures, format } = body as {
    eventTime: string;
    natureId: string;
    nameId?: string | null; // 赛事名称（可选）：null/空 = "未知"（不展示名称）；非空 = 关联标签
    customName?: string | null; // "其他"时管理员输入的自定义临时名称（最少 1 字符）
    mapId?: string | null; // 赛事地图（可选，null/undefined 表示未选择）
    opponent?: string | null; // 对手（必填，展示时拼接在性质后）
    requiredCount: number;
    squadNatures: string[]; // 每支队伍的性质 ID 列表
    format?: "BO3" | "BO5" | "R2" | null; // 赛制，null/undefined 表示未知
  };

  if (!eventTime || !natureId || !requiredCount) {
    return fail("请填写完整信息");
  }
  const required = Number(requiredCount);
  if (!Number.isInteger(required) || required <= 0) {
    return fail("要求人数必须是正整数");
  }
  // 校验赛制取值
  const validFormats = ["BO3", "BO5", "R2"];
  const formatValue = format && validFormats.includes(format) ? format : null;
  const teamCount = calculateSquadCount(required);
  if (!squadNatures || squadNatures.length !== teamCount) {
    return fail(`分队数量必须为 ${teamCount}（满足 ${teamCount}*4 >= ${required} 且差值 < 4）`);
  }
  if (!isValidSquadCount(required, teamCount)) {
    return fail("分队数量不满足规则");
  }

  // 赛事名称三种模式：
  //   - 关联标签：nameId 非空，校验标签存在且未禁用
  //   - 自定义"其他"：nameId 为空但 customName 非空（最少 1 字符），作为临时名称
  //   - "未知"：nameId 与 customName 均为空，不展示名称（主体字仅显示赛事性质）
  const trimmedCustom = customName ? customName.trim() : "";
  const useCustomName = !nameId && trimmedCustom.length > 0;
  if (customName && trimmedCustom.length === 0) {
    return fail("自定义名称不能为空白");
  }

  // 校验标签存在且未被禁用
  const nature = await prisma.eventNature.findUnique({ where: { id: natureId } });
  if (!nature) return fail("赛事性质不存在");
  if (nature.disabled) return fail("赛事性质已被禁用，请选择其他标签");

  let name: { id: string; name: string; disabled: boolean } | null = null;
  if (nameId) {
    name = await prisma.eventName.findUnique({ where: { id: nameId } });
    if (!name) return fail("赛事名称不存在");
    if (name.disabled) return fail("赛事名称已被禁用，请选择其他标签");
  }

  // 校验地图存在且未被禁用（可选，未传则跳过）
  let mapRecord = null;
  if (mapId) {
    mapRecord = await prisma.eventMap.findUnique({ where: { id: mapId } });
    if (!mapRecord) return fail("赛事地图不存在");
    if (mapRecord.disabled) return fail("赛事地图已被禁用，请选择其他标签");
  }

  // 校验分队性质存在且未被禁用
  const squadNatureIds = [...new Set(squadNatures)];
  const squadNatures_db = await prisma.squadNature.findMany({
    where: { id: { in: squadNatureIds } },
  });
  const squadNatureMap = new Map(squadNatures_db.map((s) => [s.id, s]));
  for (const snId of squadNatureIds) {
    const sn = squadNatureMap.get(snId);
    if (!sn) return fail("分队性质不存在");
    if (sn.disabled) return fail(`分队性质「${sn.name}」已被禁用，请选择其他标签`);
  }

  const eventDate = parseEventTimeLocal(eventTime);
  if (isNaN(eventDate.getTime())) return fail("时间格式错误");

  // 对手校验：必填，trim 后非空
  const trimmedOpponent = opponent ? opponent.trim() : "";
  if (!trimmedOpponent) return fail("请输入对手");

  // 主体字 title：名称 - 性质 - 对手 - 时间（无名称时省略名称段）
  const displayName = name ? name.name : useCustomName ? trimmedCustom : "";
  const title = buildEventTitle({
    displayName,
    natureName: nature.name,
    opponent: trimmedOpponent,
    eventTime: eventDate,
  });

  const event = await prisma.$transaction(async (tx) => {
    const ev = await tx.event.create({
      data: {
        title,
        eventTime: eventDate,
        natureId,
        nameId: nameId || null,
        customName: useCustomName ? trimmedCustom : null,
        mapId: mapRecord?.id ?? null,
        opponent: trimmedOpponent,
        requiredCount: required,
        format: formatValue,
        createdById: user.id,
      },
    });

    // 创建分队
    for (let i = 0; i < teamCount; i++) {
      await tx.squad.create({
        data: {
          eventId: ev.id,
          natureId: squadNatures[i],
          index: i + 1,
          capacity: 4,
        },
      });
    }

    return ev;
  });

  // 新赛事推送（fire-and-forget：未配置极光时静默跳过，不阻塞创建响应）
  void pushNewEvent(event.id, event.title, "").catch(() => {});

  return ok({ id: event.id });
});
