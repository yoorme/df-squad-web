import assert from "node:assert/strict";
import test from "node:test";
import { pollPageNumber, pollSource, pollReturn } from "./poll-navigation";

test("公告与时间统计详情返回各自的筛选及页码", () => {
  const query = new URLSearchParams("status=all&page=3&mixedPage=2&pollStatus=archived&pollPage=4");
  const polls = new URL(pollReturn(new URLSearchParams(pollSource(query, "polls"))), "http://localhost");
  assert.equal(polls.pathname, "/announcements");
  assert.equal(polls.searchParams.get("polls"), "1");
  assert.equal(polls.searchParams.get("pollStatus"), "archived");
  assert.equal(polls.searchParams.get("pollPage"), "4");
  const mixed = new URL(pollReturn(new URLSearchParams(pollSource(query, "announcements"))), "http://localhost");
  assert.equal(mixed.searchParams.has("polls"), false);
  assert.equal(mixed.searchParams.get("mixedPage"), "2");
  assert.equal(mixed.searchParams.get("status"), "all");
  assert.equal(mixed.searchParams.get("page"), "3");
  assert.equal(mixed.hash, "#polls");
});

test("旧链接与无效页码退回安全的站内默认页", () => {
  assert.equal(pollReturn(new URLSearchParams("from=announcements")), "/announcements#polls");
  assert.equal(pollReturn(new URLSearchParams("from=other&pollPage=-5&callbackUrl=ignored")), "/announcements?polls=1");
  assert.equal(pollPageNumber("113"), 113);
  for (const value of [null, "0", "1.1", "-1", "9999999", "01"]) assert.equal(pollPageNumber(value), 1);
});
