// 运行 node --import tsx --test src/lib/list-page.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { listPage, pageResult } from "./list-page";

test("未指定页码时保留旧版 App 的完整列表", () => {
  assert.equal(listPage(new URLSearchParams("status=ALL")), null);
});

test("每页多取一项判断下一页，整页和尾页均不丢失数据", () => {
  for (const size of [0, 1, 20, 21, 40, 103]) {
    const all = Array.from({ length: size }, (_, i) => i);
    const seen: number[] = [];
    for (let page = 1; page <= Math.max(1, Math.ceil(size / 20)); page++) {
      const query = listPage(new URLSearchParams({ page: String(page) }));
      assert.ok(query);
      assert.equal(query.take, 21);
      const { items, hasNext } = pageResult(all.slice(query.skip, query.skip + query.take));
      seen.push(...items);
      assert.equal(hasNext, seen.length < size);
    }
    assert.deepEqual(seen, all);
  }
});

test("无效页码不能退回全量查询", () => {
  for (const page of ["", "0", "-1", "1.5", "NaN", "1000000"]) {
    assert.throws(() => listPage(new URLSearchParams({ page })), { status: 400 });
  }
});
