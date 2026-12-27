import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { thumbnail } from "./thumbnail";

test("同一图片并发取缩略图只解码一次，保持宽高比和原图", async () => {
  const dir = await mkdtemp(join(tmpdir(), "squad-thumb-"));
  const file = join(dir, "sample.jpg");
  try {
    await sharp({ create: { width: 1920, height: 1080, channels: 3, background: "#245989" } })
      .jpeg().toFile(file);
    const original = await readFile(file);
    const first = thumbnail(file, original.length);
    assert.equal(first, thumbnail(file, original.length));
    const bytes = await first;
    assert.ok(bytes && bytes.length < original.length);
    const result = await sharp(bytes).metadata();
    assert.equal(result.width, 960);
    assert.equal(result.height, 540);
    assert.equal(result.format, "webp");
    assert.deepEqual(await readFile(file), original);
  } finally {
    await rm(file, { force: true });
    await rmdir(dir);
  }
});

test("异常或过大的文件回退至原图路径", async () => {
  assert.equal(await thumbnail("missing.jpg", 500), null);
  assert.equal(await thumbnail("large.jpg", 6 * 1024 * 1024), null);
});
