import { ApiError } from "./api";
import { autoPollTitle, beijingDate, isPollDate, isPollTime } from "./poll-input";

const MAX_OPTIONS = 60;

export function pollId(id: unknown): string {
  if (typeof id !== "string" || !id.trim() || id.length > 128 || id.includes("\0")) {
    throw new ApiError("无效的统计 ID");
  }
  return id;
}

// 编辑时只允许原样保留已存在的历史时刻。仅日期与当日零点是两个不同的选项。
export function parsePoll(input: Record<string, unknown>, now: Date = new Date(), existing?: ReadonlySet<string>) {
  if (input.title != null && typeof input.title !== "string") throw new ApiError("标题格式错误");
  const trimmed = typeof input.title === "string" ? input.title.trim() : "";
  if (trimmed.length > 80 || trimmed.includes("\0") || /[\r\n]/.test(trimmed)) {
    throw new ApiError("标题不能超过 80 个字");
  }
  const options = input.options;
  if (!Array.isArray(options) || !options.length || options.length > MAX_OPTIONS) {
    throw new ApiError("请设置 1 至 60 个候选时刻");
  }
  const today = beijingDate(now);
  const slots = options.map(option => {
    if (typeof option?.date !== "string" || !isPollDate(option.date)) {
      throw new ApiError("请选择有效日期");
    }
    if (option.time != null && (typeof option.time !== "string" || !isPollTime(option.time))) {
      throw new ApiError("请输入有效时刻（HH:mm）");
    }
    const slot: string = option.time == null ? option.date : `${option.date}T${option.time}`;
    if (option.date < today && !existing?.has(slot)) throw new ApiError("不能选择今天之前的日期");
    return slot;
  });
  if (new Set(slots).size !== slots.length) throw new ApiError("候选时刻不能重复");
  const sorted = slots.sort();
  // 标题选填；留空时按候选日期的最早/最晚日期自动命名。
  const title = trimmed || autoPollTitle(sorted);
  if (title.length > 80) throw new ApiError("标题不能超过 80 个字");
  return { title, slots: sorted };
}

export function parseChoices(ids: unknown): string[] {
  if (!Array.isArray(ids) || ids.length > MAX_OPTIONS ||
      !ids.every(id => typeof id === "string" && id.trim() && id.length <= 128 && !id.includes("\0"))) {
    throw new ApiError("无效的投票选项");
  }
  return [...new Set<string>(ids)];
}
