import { ViewTransition } from "react";
import { formatDateTime } from "@/lib/constants";
import type { Member } from "@/types";

export type Profile = Member & { createdAt: string; role: "ADMIN" | "MEMBER" };
type Entry = { id: string; name: string };

export function Identity({ member, heading = false }: { member: Profile; heading?: boolean }) {
  const Name = heading ? "h1" : "h2";
  const initial = Array.from(member.nickname)[0] || "兵";
  return <header className="identity">
    <span className="avatar" data-tone={(initial.codePointAt(0) ?? 0) % 3} aria-hidden>{initial}</span>
    <div>
      <ViewTransition name={`member-name-${member.id}`} share="md-shared-morph">
        <Name>{member.username}</Name>
      </ViewTransition>
      <p><span>{member.role === "ADMIN" ? "管理员" : "队员"}</span>
        <time dateTime={member.createdAt} title={formatDateTime(member.createdAt)}>{formatDateTime(member.createdAt).slice(0,10)} 加入</time>
      </p>
    </div>
  </header>;
}

export function MemberAttributes({ member, full = false }: { member: Profile; full?: boolean }) {
  const groups: [string, Entry[]][] = [
    ["步兵", member.abilities.filter(a => a.category === "INFANTRY")],
    ["载具", member.abilities.filter(a => a.category === "VEHICLE")],
    ["职责", member.duties.filter(d => d.name !== "无")],
    ["擅长干员", member.operators ?? []],
  ];
  return <dl className="member-attributes">
    {groups.map(([label, items]) => (full || items.length > 0) && <div key={label}>
      <dt>{label}</dt>
      <dd>{items.length ? items.map(item => <span key={item.id}>{item.name}</span>) : "暂无"}</dd>
    </div>)}
  </dl>;
}
