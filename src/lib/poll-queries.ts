import { Prisma } from "@prisma/client";
import type { PollDetail, PollOption, PollSummary } from "@/types/polls";
import { ApiError } from "./api";
import { pageResult } from "./list-page";
import { prisma } from "./prisma";

type DetailRow = Pick<PollDetail, "id" | "title" | "creator" | "isArchived"> & {
  createdAt: Date;
  closedAt: Date | null;
  optionId: string;
  slot: string;
  voters: PollOption["voters"];
};

// 一条语句在同一快照下完成可见性检查和名单读取，普通成员不加载已归档名单。
export async function pollDetail(tx: Prisma.TransactionClient, id: string, uid: string, isAdmin: boolean): Promise<PollDetail> {
  const rows = await tx.$queryRaw<DetailRow[]>`
    SELECT p.id, p.title, p."createdAt", p."closedAt", p."isArchived",
           COALESCE(author.nickname, '已注销成员') AS creator,
           o.id AS "optionId", o.slot,
           COALESCE(json_agg(json_build_object('id', voter.id, 'nickname', voter.nickname)
             ORDER BY voter.nickname, voter.id) FILTER (WHERE voter.id IS NOT NULL), '[]') AS voters
    FROM "TimePoll" p
    LEFT JOIN "User" author ON author.id = p."createdById"
    JOIN "TimePollOption" o ON o."pollId" = p.id
    LEFT JOIN "TimeVote" v ON v."optionId" = o.id
    LEFT JOIN "User" voter ON voter.id = v."userId"
    WHERE p.id = ${id} AND (${isAdmin} OR NOT p."isArchived")
    GROUP BY p.id, author.nickname, o.id
    ORDER BY o.slot
  `;
  const poll = rows[0];
  if (!poll) throw new ApiError("时间统计不存在", 404);
  const people = new Set<string>();
  const options = rows.map(({ optionId, slot, voters }) => {
    const [date, time = null] = slot.split("T");
    let selected = false;
    for (const voter of voters) {
      people.add(voter.id);
      if (voter.id === uid) selected = true;
    }
    return { id: optionId, date, time, voters, selected };
  });
  return {
    id, title: poll.title, creator: poll.creator,
    createdAt: poll.createdAt.toISOString(), closedAt: poll.closedAt?.toISOString() ?? null,
    isArchived: poll.isArchived, voted: people.has(uid),
    participantCount: people.size, optionCount: options.length, options,
  };
}

// 先分页，再在每题内复用同一组投票行，分别统计去重人数与分项票数。
// 避免两次读取之间出现改票、编辑或归档，也避免把整页投票名单拉到 Node 进程。
export async function pollPage(uid: string, archived: boolean, closed: boolean, page: { take: number; skip: number }) {
  const { take, skip } = page;
  const filter = archived
    ? Prisma.sql`"isArchived" = true`
    : Prisma.sql`"isArchived" = false AND ("closedAt" IS NOT NULL) = ${closed}`;
  const rows = await prisma.$queryRaw<PollSummary[]>`
    WITH page AS (
      SELECT id, title, "createdAt", "closedAt", "isArchived", "createdById" FROM "TimePoll"
      WHERE ${filter}
      ORDER BY "createdAt" DESC, id DESC LIMIT ${take} OFFSET ${skip}
    )
    SELECT p.id, p.title, p."createdAt", p."closedAt", p."isArchived",
           COALESCE(u.nickname, '已注销成员') AS creator, stats.*
    FROM page p LEFT JOIN "User" u ON u.id = p."createdById"
    CROSS JOIN LATERAL (
      WITH ballots AS MATERIALIZED (
        SELECT o.slot, v."userId"
        FROM "TimePollOption" o LEFT JOIN "TimeVote" v ON v."optionId" = o.id
        WHERE o."pollId" = p.id
      )
      SELECT count(*)::int AS "optionCount",
             (SELECT count(*)::int FROM (SELECT DISTINCT "userId" FROM ballots WHERE "userId" IS NOT NULL) people) AS "participantCount",
             COALESCE(bool_or(mine), false) AS voted,
             COALESCE(json_agg(json_build_object(
               'date', left(slot, 10), 'time', nullif(substr(slot, 12), ''), 'votes', votes
             ) ORDER BY slot), '[]') AS options
      FROM (
        SELECT slot, count("userId")::int AS votes, bool_or("userId" = ${uid}) AS mine
        FROM ballots GROUP BY slot
      ) slots
    ) stats
    ORDER BY p."createdAt" DESC, p.id DESC
  `;
  return pageResult(rows);
}
