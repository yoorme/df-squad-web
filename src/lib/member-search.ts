import type { Member } from "@/types";

// 目录和替补选择器共用搜索规则，支持用空格组合多个条件。
export function matchesMember(member: Member, query: string) {
  const words = query.trim().toLowerCase();
  if (!words) return true;
  const fields = [
    member.nickname, member.username,
    ...member.abilities.map(a => a.name),
    ...member.duties.map(d => d.name),
    ...(member.operators ?? []).map(o => o.name),
  ].map(value => value.toLowerCase());
  return words.split(/\s+/).every(word => fields.some(field => field.includes(word)));
}

// 批量勾选只影响当前搜索结果，保留其他条件下选中的人。
export function toggleSelection(current: ReadonlySet<string>, ids: string[]) {
  const next = new Set(current);
  const remove = ids.every(id => next.has(id));
  for (const id of ids) {
    if (remove) next.delete(id);
    else next.add(id);
  }
  return next;
}
