import assert from "node:assert/strict";
import test from "node:test";
import { matchesMember, toggleSelection } from "./member-search";
import type { Member } from "@/types";

const member: Member = {
  id: "one", nickname: "Kite", username: "测试丨Kite",
  abilities: [{ id: "a", category: "VEHICLE", name: "驾驶" }],
  duties: [{ id: "b", name: "指挥" }],
  operators: [{ id: "c", name: "蜂医" }],
};

test("成员搜索支持昵称、前缀、标签、组合条件和空关键词", () => {
  for (const q of ["", "  ", "KIt", "测试丨k", "驾驶", "蜂医", " 指挥  驾驶　Ki "]) {
    assert.ok(matchesMember(member, q));
  }
  assert.equal(matchesMember(member, "Kite 狙击"), false);
  assert.equal(matchesMember({ ...member, operators: undefined }, "蜂医"), false);
});

test("切换筛选后全选或取消全选不会丢失其他已选成员", () => {
  const existing = new Set(["a","b"]);
  const next = toggleSelection(existing, ["b","c"]);
  assert.deepEqual([...next], ["a","b","c"]);
  assert.deepEqual([...toggleSelection(next, ["b","c"])], ["a"]);
  assert.deepEqual([...existing], ["a","b"]);
});
