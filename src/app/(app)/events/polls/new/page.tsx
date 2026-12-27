import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth-server";
import { pollReturn, pollSource } from "@/lib/poll-navigation";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";
import { CreatePoll } from "./CreatePoll";
import styles from "../polls.module.css";

export default async function NewPollPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getSessionUser();
  if (user?.role !== "ADMIN") redirect("/announcements?polls=1");
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") params.set(key, value);
  }
  const mixed = params.get("from") === "announcements";
  return (
    <div className={`md-feed ${styles.editor}`}>
      <BackLink href={pollReturn(params)} label={mixed ? "返回公告" : "返回时间统计"}/>
      <PageHeader title="发起时间统计" description="全队可多选并查看名单，由管理员手动结束。"/>
      <CreatePoll source={pollSource(params, mixed ? "announcements" : "polls")}/>
    </div>
  );
}
