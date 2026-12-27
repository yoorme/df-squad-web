import assert from "node:assert/strict";
import test from "node:test";
import { readJsonObject } from "./json-body";

function request(value: string, contentType = "application/json; charset=utf-8") {
  return new Request("http://localhost", { method: "POST", headers: { "content-type": contentType }, body: value });
}

test("JSON 输入按实际字节数设限，兼容 Android 字符集参数", async () => {
  const json = JSON.stringify({ title: "训练" });
  const size = Buffer.byteLength(json);
  assert.deepEqual(await readJsonObject(request(json), size), { title: "训练" });
  await assert.rejects(readJsonObject(request(json), size - 1), { status: 413 });
  const tooLarge = request(json);
  tooLarge.headers.set("content-length", "50000");
  await assert.rejects(readJsonObject(tooLarge, size), { status: 413 });
  assert.equal(tooLarge.bodyUsed, false);
});

test("无效 JSON、数组、错误内容类型均作为输入错误", async () => {
  for (const value of ["", "{", "[]", "null", "false"]) {
    await assert.rejects(readJsonObject(request(value)), { status: 400 });
  }
  await assert.rejects(readJsonObject(request("{}", "text/plain")), { status: 415 });
});
