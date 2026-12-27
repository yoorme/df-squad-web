import { apiFetch, apiJson } from "@/lib/client-api";
import type { PollDetail, PollSlot } from "@/types/polls";

export function slotLabel({ date, time }: PollSlot) {
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  return `${date} 周${"日一二三四五六"[weekday]} · ${time ?? "仅日期"}`;
}

type PollWritePayload =
  | { title: string; options: PollSlot[] }
  | { id: string; optionIds: string[] }
  | { id: string; closed: true }
  | { id: string; archived: boolean }
  | {
      id: string;
      title: string;
      options: PollSlot[];
      expected: { title: string; optionIds: string[] };
    };

export async function writePoll(
  method: "POST" | "PUT" | "PATCH",
  payload: PollWritePayload,
): Promise<PollDetail> {
  const result = await apiJson<PollDetail>("/api/events/polls", method, payload);
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

export async function deletePoll(id: string): Promise<void> {
  const result = await apiFetch(`/api/events/polls?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!result.ok) throw new Error(result.error);
}
