import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth-server";
import { EditPoll } from "./EditPoll";

export default async function EditPollPage() {
  const user = await getSessionUser();
  if (user?.role !== "ADMIN") redirect("/announcements?polls=1");
  return <EditPoll/>;
}
