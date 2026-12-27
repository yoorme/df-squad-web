import Link from "next/link";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { PageHeader } from "@/components/ui/PageHeader";

const sections = [
  ["events", "赛事管理", "创建赛事，调整赛制、地图与分队", "emoji_events"],
  ["announcements", "公告管理", "发布、编辑与归档战队公告", "campaign"],
  ["users", "用户管理", "维护成员账号、角色与权限", "groups"],
  ["invitations", "邀请码管理", "生成邀请码，查看使用情况", "invite"],
  ["tags", "标签维护", "管理作战能力、干员、地图与分队标签", "list"],
  ["team", "战队管理", "修改战队名称前缀与队徽", "shield"],
  ["uploads", "图片管理", "查看公告图片与存储使用情况", "image"],
] as const;

export default function AdminHome() {
  return <div className="page-stack">
    <PageHeader title="战队管理" actions={<>
      <Link href="/admin/announcements/new" className="md-btn"><MaterialIcon name="campaign" size={20}/>发布公告</Link>
      <Link href="/admin/events/new" className="md-btn md-btn-filled"><MaterialIcon name="add" size={20}/>创建赛事</Link>
    </>}/>
    <div className="admin-grid md-stagger">
      {sections.map(([route,title,desc,icon]) => (
        <Link key={route} href={`/admin/${route}`} className="md-card" transitionTypes={["nav-forward"]}>
          <span><MaterialIcon name={icon} size={25}/></span>
          <div><h2>{title}</h2><p>{desc}</p></div>
          <MaterialIcon name="keyboard_arrow_right" size={20}/>
        </Link>
      ))}
    </div>
  </div>;
}
