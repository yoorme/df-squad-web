import assert from "node:assert/strict";
import test from "node:test";
import { formatDateTime } from "./constants";
import { parseEventTimeLocal } from "./event-time";
import { rosterSlots } from "./roster";

test("20 人阵容先排正式队员，替补仅占剩余格数", () => {
  assert.deepEqual(rosterSlots(0,0), { main:0, reserve:0, free:20 });
  assert.deepEqual(rosterSlots(1,5), { main:1, reserve:5, free:14 });
  assert.deepEqual(rosterSlots(20,5), { main:20, reserve:0, free:0 });
  assert.deepEqual(rosterSlots(8,3), { main:8, reserve:3, free:9 });
  assert.deepEqual(rosterSlots(19,4), { main:19, reserve:1, free:0 });
  assert.deepEqual(rosterSlots(23,2), { main:20, reserve:0, free:0 });
});

test("北京时间跨年与月末，编辑后保持相同时间", () => {
  for (const [utc,display] of [
    ["2026-12-31T16:00:00.000Z","2027-01-01 00:00"],
    ["2028-02-29T15:59:00.000Z","2028-02-29 23:59"],
    ["2028-02-29T16:00:00.000Z","2028-03-01 00:00"],
  ]) {
    assert.equal(formatDateTime(utc),display);
    assert.equal(parseEventTimeLocal(display.replace(" ","T")).toISOString(),utc);
  }
});
