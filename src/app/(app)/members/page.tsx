"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { matchesMember } from "@/lib/member-search";
import { SkeletonList, ErrorState, Empty } from "@/components/ui/StateView";
import { PageHeader } from "@/components/ui/PageHeader";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { Identity, MemberAttributes, type Profile } from "@/components/ui/MemberProfile";

export default function MembersPage() {
  const params = useSearchParams();
  const [keyword, setKeyword] = useState(params.get("q") ?? "");
  const { data: members, error, isLoading, mutate } = useSWR<Profile[]>("/api/members", fetcher);
  function search(value: string) {
    setKeyword(value);
    const url = new URL(window.location.href);
    if (value) url.searchParams.set("q",value);
    else url.searchParams.delete("q");
    window.history.replaceState(null,"",url);
  }

  const all = members ?? [];
  const key = keyword.trim().toLocaleLowerCase();
  const filtered = all.filter(m => matchesMember(m, key));

  return (
    <div className="md-feed members">
      <PageHeader
        title="战队成员"
        description={members && <span role="status">{key ? `找到 ${filtered.length} 位成员` : `共 ${all.length} 位成员`}</span>}
        actions={
          <div className="member-search">
            <MaterialIcon name="search" size={22}/>
            <input type="search" name="q" placeholder="搜索昵称、职责、能力或擅长干员" aria-label="搜索昵称、职责、能力或擅长干员"
              value={keyword} autoComplete="off" onChange={e => search(e.target.value)}/>
            {keyword && <button className="md-icon-btn" aria-label="清除搜索" onClick={() => search("")}>
              <MaterialIcon name="close" size={20}/></button>}
          </div>
        }
      />
      {isLoading && !members ? <SkeletonList count={4} /> :
        error && !members ? <ErrorState message={error.message || "加载失败"} onRetry={() => mutate()} /> :
          !filtered.length ? <Empty icon={<MaterialIcon name="groups" size={34}/>} text={key ? "没有匹配的成员" : "暂无成员"}>
            {key && <button className="md-btn" onClick={() => search("")}>显示全部成员</button>}
          </Empty> : (
          <div className="member-grid md-stagger">
            {filtered.map(m => (
              <Link key={m.id} href={`/members/${m.id}${keyword ? "?q="+encodeURIComponent(keyword) : ""}`} prefetch={false}
                className="md-card member-card" transitionTypes={["nav-forward"]}>
                <Identity member={m}/>
                <MemberAttributes member={m}/>
              </Link>
            ))}
          </div>
        )}
    </div>
  );
}
