"use client";

import { useParams, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorState, SkeletonDetail } from "@/components/ui/StateView";
import { CreatePoll } from "../../new/CreatePoll";
import { fetcher } from "@/lib/fetcher";
import { pollSource } from "@/lib/poll-navigation";
import type { PollDetail } from "@/types/polls";
import styles from "../../polls.module.css";

export function EditPoll() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const source = pollSource(params, params.get("from") === "announcements" ? "announcements" : "polls");
  const { data: poll, error, mutate } = useSWR<PollDetail>(
    id ? "/api/events/polls?id=" + encodeURIComponent(id) : null, fetcher,
  );
  const back = "/events/polls/" + id + "?" + source;
  return (
    <div className={`md-feed ${styles.editor}`}>
      <BackLink href={back} label="返回时间统计"/>
      <PageHeader title="编辑时间统计" description="修改标题与候选时刻；保留的候选时刻投票不变，移除的候选时刻会一并删除其投票。"/>
      {error && !poll ? (
        <ErrorState message={error.message || "加载失败"} onRetry={() => mutate()}/>
      ) : !poll ? <SkeletonDetail/> : <CreatePoll key={id} initial={poll} source={source}/>}
    </div>
  );
}
