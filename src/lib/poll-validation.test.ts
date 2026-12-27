import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays, autoPollTitle, beijingDate, nextSaturday, pollDateFromParts, pollTimeFromParts,
} from "./poll-input";
import { parseChoices, parsePoll } from "./poll-validation";

const title = "周末训练时间";
const date = "2028-02-29";
// 北京时间 2026-12-27 12:00；固定时钟让今天/过去日期测试不随运行日期漂移。
const now = new Date("2026-12-27T04:00:00Z");

test("日期票与同日不同时间独立，日期不转换时区，排序后保留午夜", () => {
  const poll = parsePoll({ title: "  " + title, options: [
    { date, time: "20:00" }, { date, time: null }, { date, time: "00:00" }, { date: "2027-01-01" },
  ] }, now);
  assert.deepEqual(poll, { title, slots: ["2027-01-01", date, date + "T00:00", date + "T20:00"] });
});

test("拦截缺失或无效日期、时间和重复时段", () => {
  for (const value of [undefined, null, 1, "0000-01-01", "2027-02-29", "2026-04-31", "2026-2-1", "2026-10-01Z"]) {
    assert.throws(() => parsePoll({ title, options: [{ date: value }] }, now), { status: 400 });
  }
  for (const time of [1, "", "20:0", "24:00", "12:60", "20:00Z"]) {
    assert.throws(() => parsePoll({ title, options: [{ date, time }] }, now), { status: 400 });
  }
  assert.throws(() => parsePoll({ title, options: [{ date }, { date, time: null }] }, now), { status: 400 });
});

test("标题选填，留空时按候选日期范围自动命名", () => {
  const single = parsePoll({ options: [{ date, time: "20:00" }, { date, time: null }] }, now);
  assert.equal(single.title, "2.29时间统计");
  assert.equal(parsePoll({ title: "   ", options: [{ date: "2027-01-01" }] }, now).title, "1.1时间统计");
  const range = parsePoll({ options: [
    { date: "2027-01-01", time: "20:00" }, { date: "2026-12-30" }, { date: "2028-02-29" }, { date: "2027-01-01" },
  ] }, now);
  assert.equal(range.title, "12.30-2.29时间统计");
  assert.equal(autoPollTitle(["2026-11-29T09:00", "2026-11-27"]), "11.27-11.29时间统计");
  assert.equal(parsePoll({ title: "标".repeat(80), options: [{ date }] }, now).title.length, 80);
  for (const invalid of [{ title: 1, options: [{ date }] }, { title: "a".repeat(81), options: [{ date }] },
    { title: "a\nb", options: [{ date }] }, { title, options: [] }, { title, options: [null] }]) {
    assert.throws(() => parsePoll(invalid, now), { status: 400 });
  }
});

test("创建时只能选择今天及以后（北京时间自然日），编辑时允许保留历史日期", () => {
  assert.equal(parsePoll({ options: [{ date: "2026-12-27", time: "00:00" }] }, now).slots[0], "2026-12-27T00:00");
  assert.throws(() => parsePoll({ options: [{ date: "2026-12-26" }] }, now), { status: 400 });
  const retained = new Set(["2026-12-26", "2026-12-26T20:00"]);
  assert.equal(parsePoll({ title, options: [{ date: "2026-12-26" }] }, now, retained).slots[0], "2026-12-26");
  assert.throws(() => parsePoll({ options: [{ date: "2026-12-26", time: "19:00" }] }, now, retained), { status: 400 });
  // UTC 16:00 已是北京时间次日 00:00。
  const beforeMidnight = new Date("2026-12-26T15:59:59Z");
  const afterMidnight = new Date("2026-12-26T16:00:00Z");
  assert.equal(beijingDate(beforeMidnight), "2026-12-26");
  assert.equal(beijingDate(afterMidnight), "2026-12-27");
  assert.throws(() => parsePoll({ options: [{ date: "2026-12-26" }] }, afterMidnight), { status: 400 });
  assert.equal(parsePoll({ options: [{ date: "2026-12-27" }] }, afterMidnight).slots[0], "2026-12-27");
});

test("年月日、时分输入框与日期推算", () => {
  assert.equal(pollDateFromParts("2028", "2", "29"), "2028-02-29");
  assert.equal(pollDateFromParts("2027", "01", "05"), "2027-01-05");
  for (const parts of [["2027", "2", "29"], ["2027", "13", "1"], ["27", "1", "1"], ["2027", "", "1"], ["2027", "1", "00"]]) {
    assert.equal(pollDateFromParts(parts[0], parts[1], parts[2]), "");
  }
  assert.equal(pollTimeFromParts("20", "00"), "20:00");
  assert.equal(pollTimeFromParts("9", "7"), "09:07");
  assert.equal(pollTimeFromParts("00", "59"), "00:59");
  for (const pair of [["24", "00"], ["23", "60"], ["", "00"], ["1", ""], ["1x", "2"]]) {
    assert.equal(pollTimeFromParts(pair[0], pair[1]), "");
  }
  assert.equal(nextSaturday("2026-12-27"), "2027-01-02");
  assert.equal(nextSaturday("2026-12-26"), "2027-01-02");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("候选数量边界", () => {
  const options = Array.from({ length: 60 }, (_, i) => ({ date, time: "12:" + String(i).padStart(2, "0") }));
  assert.equal(parsePoll({ title: "题".repeat(80), options }, now).slots.length, 60);
  assert.throws(() => parsePoll({ title, options: [...options, { date }] }, now), { status: 400 });
});

test("重复选项只计一票，只有显式空数组表示撤票", () => {
  assert.deepEqual(parseChoices(["a", "a", "b"]), ["a", "b"]);
  assert.deepEqual(parseChoices([]), []);
  for (const ids of [undefined, null, "", 1, [false], [""], ["a", "  "], Array(61).fill("a")]) {
    assert.throws(() => parseChoices(ids), { status: 400 });
  }
});
