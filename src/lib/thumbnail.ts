import sharp from "sharp";

// 一个固定尺寸。重复请求共享任务，客户端用 UUID 长缓存；并发解码不超过两张。
const pending = new Map<string, Promise<Buffer | null>>();
const slots = [Promise.resolve(), Promise.resolve()];
let nextSlot = 0;

export function thumbnail(path: string, size: number): Promise<Buffer | null> {
  const running = pending.get(path);
  if (running) return running;
  if (pending.size >= 64 || size > 5 * 1024 * 1024) return Promise.resolve(null);
  const index = nextSlot;
  nextSlot = (nextSlot + 1) % slots.length;
  const job = slots[index]
    .then(() => sharp(path, { limitInputPixels: 40_000_000, sequentialRead: true })
      .rotate()
      .resize(960, 960, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer())
    .then(bytes => bytes.length < size ? bytes : null)
    .catch(() => null)
    .finally(() => pending.delete(path));
  slots[index] = job.then(() => undefined);
  pending.set(path, job);
  return job;
}
