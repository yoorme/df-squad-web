"use client";

import { useParams, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { Identity, MemberAttributes, type Profile } from "@/components/ui/MemberProfile";
import { fetcher } from "@/lib/fetcher";
import { SkeletonDetail, ErrorState } from "@/components/ui/StateView";
import { BackLink } from "@/components/ui/BackLink";

export default function MemberDetailPage() {
  const keyword = useSearchParams().get("q");
  const params = useParams<{ id: string }>();
  const { data: member, error, isLoading, mutate } = useSWR<Profile>(
    params.id ? `/api/members/${encodeURIComponent(params.id)}` : null,
    fetcher
  );

  if (isLoading && !member) {
    return <SkeletonDetail />;
  }
  if (error && !member) {
    return <ErrorState message={error.message || "加载失败"} onRetry={() => mutate()} />;
  }
  if (!member) {
    return (
      <div style={{ maxWidth: 880, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
        <BackLink href="/members" label="返回队员列表" />
        <div className="md-card" style={{ padding: 40, textAlign: "center" }}>队员不存在</div>
      </div>
    );
  }

  return <div className="member-detail page-stack">
    <BackLink href={keyword ? "/members?q=" + encodeURIComponent(keyword) : "/members"} label="返回成员列表"/>
    <article className="md-card member-card">
      <Identity member={member} heading/>
      <MemberAttributes member={member} full/>
    </article>
  </div>;
}
