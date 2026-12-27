// 仅使用独立的本地测试数据库和与之配对的本地 Next 服务。
// MMR_TEST_URL=http://127.0.0.1:3309 DATABASE_URL=.../mmr_test node --import tsx --test tests/events.integration.test.ts
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import bcrypt from "bcryptjs";
import { prisma as db } from "../src/lib/prisma";
import { authConfig } from "../src/auth";

const base = process.env.MMR_TEST_URL;
describe("时间统计与赛事报名（隔离 PostgreSQL）", { skip: !base }, () => {
  const prefix = "test_" + randomBytes(6).toString("hex");
  const password = randomBytes(16).toString("hex");
  const admin = prefix + "_admin";
  const member = prefix + "_member";
  const others = Array.from({ length: 6 }, (_, i) => prefix + "_" + i);
  const users = [admin, member, ...others];
  const tokens = new Map<string, string>();
  const polls = "/api/events/polls";
  const pool = "/api/admin/events/substitutes";
  const register = "/api/events/register";
  const assign = "/api/events/assign";
  let ready = false;
  const date = "2099-01-01";
  const slots = [{ date, time: null }, { date, time: "00:00" }, { date, time: "20:00" }];

  async function api(user: string, method: string, path: string, body?: unknown) {
    const headers = new Headers({ "Content-Type": "application/json" });
    if (user) headers.set("Authorization", "Bearer " + tokens.get(user));
    const result = await fetch(base + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "error",
    });
    const json = await result.json();
    return { status: result.status, ...json };
  }

  before(async () => {
    const url = new URL(process.env.DATABASE_URL!);
    assert.match(url.hostname, /^(127\.0\.0\.1|localhost)$/);
    assert.match(url.pathname, /^\/[a-z0-9_]+_(test|review)$/);
    assert.match(base!, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
    const team = await db.siteSetting.findUnique({ where: { id: "global" } });
    const passwordHash = await bcrypt.hash(password, 4);
    await db.user.createMany({ data: users.map(id => ({
      id, nickname: id, username: (team?.teamPrefix ?? "") + id,
      role: id === admin ? "ADMIN" : "MEMBER", passwordHash,
    })) });
    ready = true;
    await db.eventNature.create({ data: { id: prefix, name: prefix } });
    await db.squadNature.create({ data: { id: prefix, name: prefix } });
    for (const username of [admin, member]) {
      const res = await api("", "POST", "/api/auth/app-login", { username, password });
      assert.equal(res.status, 200, res.error);
      assert.equal(res.data.user.id, username);
      tokens.set(username, res.data.token);
    }
  });

  after(async () => {
    if (ready) {
      await db.timePoll.deleteMany({ where: { createdById: admin } });
      await db.event.deleteMany({ where: { createdById: admin } });
      await db.squadNature.deleteMany({ where: { id: prefix } });
      await db.eventNature.deleteMany({ where: { id: prefix } });
      await db.user.deleteMany({ where: { id: { in: users } } });
    }
    await db.$disconnect();
  });

  async function newPoll() {
    const res = await api(admin, "POST", polls, { title: "", options: slots });
    assert.equal(res.status, 200, res.error);
    return res.data as { id: string; title: string; options: { id: string }[] };
  }

  async function newEvent(capacity = 1) {
    return db.event.create({
      data: {
        title: prefix, eventTime: new Date(Date.now() + 86400000), requiredCount: capacity,
        createdById: admin, natureId: prefix,
        squads: { create: [1, 2].map(index => ({ index, capacity, natureId: prefix })) },
      },
      include: { squads: { orderBy: { index: "asc" } } },
    });
  }

  async function add(eventId: string, userIds: string[]) {
    const result = await api(admin, "POST", pool, { eventId, userIds });
    assert.equal(result.status, 200, result.error);
    return db.registration.findMany({ where: { eventId, status: "REGISTERED" }, orderBy: { userId: "asc" } });
  }

  test("同日多选按人去重，日期票与午夜分开，编辑保留原选票，归档恢复与结束互不覆盖", async () => {
    const { id, title, options } = await newPoll();
    assert.equal(title, "1.1时间统计");
    const ballot = { id, optionIds: [options[0].id, options[1].id] };
    assert.equal((await api(member, "PUT", polls, ballot)).data.participantCount, 1);
    const list = await api(member, "GET", polls + "?closed=false&page=1");
    const row = list.data.items.find((item: { id: string }) => item.id === id);
    assert.equal(row.voted, true);
    assert.equal(row.optionCount, 3);
    assert.equal(row.participantCount, 1);
    assert.deepEqual(row.options, slots.map((slot, i) => ({ ...slot, votes: i === 2 ? 0 : 1 })));
    const edit = await api(admin, "PATCH", polls, { id, title, options: [slots[1], { date: "2099-01-03" }] });
    assert.equal(edit.data.title, "1.1-1.3时间统计");
    assert.equal(edit.data.options[0].id, options[1].id);
    assert.equal(edit.data.participantCount, 1);
    assert.equal((await api(member, "PUT", polls, ballot)).status, 400);
    assert.equal((await api(member, "PATCH", polls, { id, archived: true })).status, 403);
    assert.equal((await api(admin, "PATCH", polls, { id, archived: true })).data.isArchived, true);
    assert.equal((await api(member, "GET", polls + "?id=" + id)).status, 404);
    assert.equal((await api(member, "GET", polls + "?archived=true")).status, 403);
    assert.equal((await api(member, "PUT", polls, { id, optionIds: [] })).status, 409);
    const archived = await api(admin, "GET", polls + "?archived=true&page=1");
    assert.ok(archived.data.items.some((item: { id: string }) => item.id === id));
    assert.equal((await api(admin, "PATCH", polls, { id, archived: false })).data.isArchived, false);
    assert.equal((await api(member, "PUT", polls, { id, optionIds: [] })).data.participantCount, 0);
    await api(admin, "PATCH", polls, { id, closed: true });
    assert.equal((await api(member, "PUT", polls, { id, optionIds: [] })).status, 409);
    assert.equal((await api(member, "DELETE", polls + "?id=" + id)).status, 403);
    assert.equal((await api(admin, "DELETE", polls + "?id=" + id)).status, 200);
    assert.equal(await db.timePollOption.count({ where: { pollId: id } }), 0);
  });

  test("改票时列表中的参与人数、本人状态和候选票数来自同一快照", async () => {
    const { id, options } = await newPoll();
    const vote = (value: boolean) => api(member, "PUT", polls, { id, optionIds: value ? [options[0].id] : [] });
    for (let i = 0; i < 10; i++) {
      const [write, list] = await Promise.all([vote(i % 2 === 0), api(member, "GET", polls + "?page=1")]);
      assert.equal(write.status, 200);
      const row = list.data.items.find((item: { id: string }) => item.id === id);
      assert.equal(row.participantCount, row.options[0].votes);
      assert.equal(row.voted, row.participantCount > 0);
    }
  });

  test("编辑可原样保留历史时刻，但不能新增过去的时刻", async () => {
    const { id } = await newPoll();
    const past = { date: "2020-02-29", time: "18:00" };
    await db.timePollOption.create({ data: { pollId: id, slot: past.date + "T" + past.time } });
    const edit = (options: unknown[]) => api(admin, "PATCH", polls, { id, title: "历史", options });
    assert.equal((await edit([past, ...slots])).status, 200);
    assert.equal((await edit([{ ...past, time: "18:01" }, ...slots])).status, 400);
    assert.equal(await db.timePollOption.count({ where: { pollId: id, slot: "2020-02-29T18:00" } }), 1);
  });

  test("拒绝含多个操作的时间统计变更，避免只执行一半", async () => {
    const { id } = await newPoll();
    assert.equal((await api(admin, "PATCH", polls, { id, archived: true, closed: true })).status, 400);
    assert.equal((await api(admin, "GET", polls + "?id=" + id)).data.isArchived, false);
  });

  test("第二位管理员的旧编辑页不能覆盖新增的候选和选票，正常投票不影响编辑", async () => {
    const { id, title, options } = await newPoll();
    const expected = { title, optionIds: options.map(o => o.id) };
    await api(member, "PUT", polls, { id, optionIds: [options[0].id] });
    const first = await api(admin, "PATCH", polls, { id, title, options: [...slots, { date: "2099-02-04" }], expected });
    assert.equal(first.status, 200);
    const added = first.data.options[3].id;
    await api(member, "PUT", polls, { id, optionIds: [added] });
    const stale = await api(admin, "PATCH", polls, { id, title: "另一个标题", options: slots, expected });
    assert.equal(stale.status, 409);
    assert.equal(await db.timeVote.count({ where: { optionId: added } }), 1);
  });

  test("编辑版本必须是加载时的唯一候选快照", async () => {
    const { id, title, options } = await newPoll();
    const base = { id, title, options: slots };
    assert.equal((await api(admin, "PATCH", polls, {
      ...base, expected: { title, optionIds: [options[0].id, options[0].id] },
    })).status, 400);
    assert.equal((await api(admin, "PATCH", polls, {
      ...base, expected: { title, optionIds: options.map(option => option.id).slice(1) },
    })).status, 409);
    assert.equal((await api(admin, "PATCH", polls, { id, expected: { title, optionIds: [] } })).status, 400);
    assert.equal(await db.timePollOption.count({ where: { pollId: id } }), slots.length);
  });

  test("分队和替补切换时，详情始终只出现一份本人的报名", async () => {
    const { id: eventId, squads } = await newEvent();
    const [reg] = await add(eventId, [member]);
    for (let i = 0; i < 14; i++) {
      const [move, detail] = await Promise.all([
        api(admin, "PATCH", assign, { registrationId: reg.id, targetSquadId: i % 2 ? null : squads[0].id }),
        api(member, "GET", "/api/events?id=" + eventId),
      ]);
      assert.equal(move.status, 200);
      assert.equal(detail.status, 200);
      const row = detail.data;
      assert.equal(row.totalRegistered + row.totalSubstitutes, 1);
      assert.equal(row.myRegistration.isSubstitute, row.totalSubstitutes === 1);
    }
  });

  test("重复提交同一张票不重写已有记录", async () => {
    const { id, options } = await newPoll();
    const optionId = options[0].id;
    const vote = () => api(member, "PUT", polls, { id, optionIds: [optionId] });
    const stamp = async () => (await db.$queryRaw<{ version: string }[]>`
      SELECT xmin::text AS version FROM "TimeVote" WHERE "optionId" = ${optionId} AND "userId" = ${member}
    `)[0].version;
    await vote();
    const before = await stamp();
    await vote();
    assert.equal(await stamp(), before);
  });

  test("同时删除的两次请求分别返回成功与已不存在", async () => {
    const { id } = await newPoll();
    const results = await Promise.all([1, 2].map(() => api(admin, "DELETE", polls + "?id=" + id)));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 404]);
  });

  test("管理替补和本人报名使用同一容量，保留正式队员，取消后可以重新加入", async () => {
    const { id: eventId, squads } = await newEvent();
    const squadId = squads[0].id;
    assert.equal((await api(member, "POST", pool, { eventId, userIds: [member] })).status, 403);
    const r = await api(member, "POST", register, { eventId, squadId });
    assert.equal(r.data.isSubstitute, false);
    const ids = [member, others[0], others[0]];
    assert.deepEqual((await api(admin, "POST", pool, { eventId, userIds: ids })).data, { added: 1, skipped: 1 });
    const path = pool + "?eventId=" + eventId + "&registrationId=";
    assert.equal((await api(admin, "DELETE", path + r.data.registrationId)).status, 409);
    const sub = await db.registration.findFirstOrThrow({ where: { eventId, userId: others[0] } });
    assert.equal((await api(admin, "DELETE", path + sub.id)).status, 200);
    assert.equal((await api(admin, "DELETE", path + sub.id)).status, 409);
    const again = await add(eventId, [others[0]]);
    assert.equal(again.length, 2);
    assert.equal(again.find(x => x.userId === member)?.squadId, squadId);
    const fallback = await api(admin, "POST", register, { eventId, squadId });
    assert.equal(fallback.data.fellbackToSubstitute, true);
    await db.event.update({ where: { id: eventId }, data: { eventTime: new Date(Date.now() - 1000) } });
    assert.equal((await api(admin, "DELETE", path + fallback.data.registrationId)).status, 409);
    assert.equal((await api(admin, "POST", pool, { eventId, userIds: [others[1]] })).status, 409);
    assert.equal((await api(member, "DELETE", register + "?registrationId=" + r.data.registrationId)).status, 400);
  });

  test("同一报名出现多项目标时拒绝整批，容量校验与实际写入一致", async () => {
    const { id: eventId, squads } = await newEvent();
    const [a, b] = await add(eventId, others.slice(0, 2));
    const moves = [
      { registrationId: a.id, targetSquadId: squads[0].id },
      { registrationId: b.id, targetSquadId: squads[0].id },
      { registrationId: a.id, targetSquadId: null },
    ];
    assert.equal((await api(admin, "PATCH", assign, { eventId, moves })).status, 400);
    assert.equal(await db.registration.count({ where: { eventId, isSubstitute: false } }), 0);
  });

  test("互换满员分队可原子保存，单条旧接口仍可退回替补", async () => {
    const { id: eventId, squads } = await newEvent();
    const regs = await add(eventId, others.slice(0, 2));
    for (const targets of [squads, [...squads].reverse()]) {
      const moves = regs.map((r, i) => ({ registrationId: r.id, targetSquadId: targets[i].id }));
      assert.equal((await api(admin, "PATCH", assign, { eventId, moves })).data.updated, 2);
    }
    assert.equal((await api(admin, "PATCH", assign, { registrationId: regs[0].id, targetSquadId: null })).status, 200);
    const result = await db.registration.findUniqueOrThrow({ where: { id: regs[0].id } });
    assert.equal(result.isSubstitute, true);
    assert.equal(result.squadId, null);
  });

  test("并发分配同一名额，只有一次成功", async () => {
    const { id: eventId, squads } = await newEvent();
    const regs = await add(eventId, others);
    const results = await Promise.all(regs.map(({ id: registrationId }) =>
      api(admin, "PATCH", assign, { eventId, moves: [{ registrationId, targetSquadId: squads[0].id }] })));
    assert.equal(results.filter(r => r.ok).length, 1);
    assert.equal(await db.registration.count({ where: { squadId: squads[0].id, status: "REGISTERED" } }), 1);
  });

  test("重新报名生成新记录，旧移出请求不影响新一轮报名", async () => {
    const { id: eventId } = await newEvent();
    const [previous] = await add(eventId, [member]);
    const path = pool + "?eventId=" + eventId + "&registrationId=" + previous.id;
    assert.equal((await api(admin, "DELETE", path)).status, 200);
    const next = await api(member, "POST", register, { eventId, asSubstitute: true });
    assert.notEqual(next.data.registrationId, previous.id);
    assert.equal((await api(admin, "DELETE", path)).status, 409);
    assert.equal(await db.registration.count({ where: { eventId, status: "REGISTERED" } }), 1);
  });

  test("输入格式不完整时不修改分队，返回可识别的业务错误", async () => {
    const { id: eventId } = await newEvent();
    const [r] = await add(eventId, [member]);
    assert.equal((await api(admin, "PATCH", assign, { registrationId: r.id })).status, 400);
    assert.equal((await api(admin, "PATCH", assign, { eventId, moves: [null] })).status, 400);
    assert.equal((await api(member, "POST", register, { eventId, asSubstitute: "false" })).status, 400);
  });

  test("时间统计拒绝过大的请求体", async () => {
    const res = await api(admin, "POST", polls, { title: "长".repeat(30000), options: slots });
    assert.equal(res.status, 413);
  });

  test("登录和资料接口拒绝异常输入且不修改账号", async () => {
    assert.equal((await api("", "POST", "/api/auth/app-login", {
      username: member, password: "x".repeat(9000),
    })).status, 413);
    const before = await db.user.findUniqueOrThrow({ where: { id: member } });
    for (const body of [
      { nickname: 1 },
      { abilityIds: "not-an-array" },
      { dutyIds: [1] },
      { operatorIds: Array.from({ length: 101 }, () => "x") },
    ]) {
      assert.equal((await api(member, "PATCH", "/api/me", body)).status, 400);
    }
    const after = await db.user.findUniqueOrThrow({ where: { id: member } });
    assert.equal(after.nickname, before.nickname);
    assert.equal(after.username, before.username);
    assert.equal(await db.userAbility.count({ where: { userId: member } }), 0);
  });

  test("管理员移出、队员报名和调队同时发生时，名单与成功响应一致", async () => {
    const { id: eventId, squads } = await newEvent();
    const [reserve] = await add(eventId, [others[0]]);
    const squadId = squads[0].id;
    const [assigned, removed, joined] = await Promise.all([
      api(admin, "PATCH", assign, { registrationId: reserve.id, targetSquadId: squadId }),
      api(admin, "DELETE", pool + "?eventId=" + eventId + "&registrationId=" + reserve.id),
      api(member, "POST", register, { eventId, squadId }),
    ]);
    assert.equal(joined.status, 200);
    assert.notEqual(assigned.ok, removed.ok);
    assert.equal(assigned.ok, joined.data.isSubstitute);
    const active = await db.registration.findMany({ where: { eventId, status: "REGISTERED", squadId } });
    assert.equal(active.length, 1);
    assert.equal(active[0].userId, assigned.ok ? reserve.userId : member);
  });

  test("截止或归档后保留管理员内部调队，不再增删报名", async () => {
    const { id: eventId, squads } = await newEvent();
    const [r] = await add(eventId, [member]);
    await db.event.update({ where: { id: eventId }, data: { status: "ARCHIVED", eventTime: new Date(0) } });
    const move = { registrationId: r.id, targetSquadId: squads[0].id };
    assert.equal((await api(admin, "PATCH", assign, { eventId, moves: [move] })).status, 200);
    assert.equal((await api(admin, "PATCH", assign, { ...move, targetSquadId: null })).status, 200);
    assert.equal((await api(admin, "DELETE", pool + "?eventId=" + eventId + "&registrationId=" + r.id)).status, 409);
    assert.equal((await api(member, "POST", register, { eventId, asSubstitute: true })).status, 400);
  });

  test("网页刷新资料只允许当前会话版本，改密前的会话不会续期", async () => {
    const id = others[0];
    const jwt = authConfig.callbacks!.jwt!;
    // Auth.js 在 update 回调中不传登录时的 user，类型定义仍将它标作必填。
    const refresh = (ver?: number) => jwt({ trigger: "update", token: { id, ver } } as unknown as Parameters<typeof jwt>[0]);
    assert.equal((await refresh(0))?.nickname, id);
    await db.user.update({ where: { id }, data: { tokenVersion: { increment: 1 } } });
    assert.equal(await refresh(0), null);
    assert.equal(await refresh(), null);
    assert.equal((await refresh(1))?.ver, 1);
    await db.user.update({ where: { id }, data: { disabled: true } });
    assert.equal(await refresh(1), null);
  });

  test("App 改密后所有旧登录失效，同一旧密码的并发修改只允许一次", async () => {
    const updates = await Promise.all([1, 2].map(i => api(member, "PATCH", "/api/me", {
      oldPassword: password, password: password + i,
    })));
    assert.equal(updates.filter(r => r.ok).length, 1);
    assert.equal((await api(member, "GET", polls)).status, 401);
    const row = await db.user.findUniqueOrThrow({ where: { id: member } });
    assert.equal(row.tokenVersion, 1);
  });
});
