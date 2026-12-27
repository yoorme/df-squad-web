// 与 App 保持一致，图示固定 20 人。实际名额及溢出的替补数单独显示。
export const TEAM_SIZE = 20;
export function rosterSlots(registered: number, substitutes: number) {
  const main = Math.max(0, Math.min(TEAM_SIZE, registered));
  const reserve = Math.max(0, Math.min(TEAM_SIZE - main, substitutes));
  return { main, reserve, free: TEAM_SIZE - main - reserve };
}
