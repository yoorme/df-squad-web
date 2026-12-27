import { redirect } from "next/navigation";

// 时间统计已并入公告页，旧地址保留跳转。
export default function PollsRedirect() {
  redirect("/announcements?polls=1");
}
