type Params = Pick<URLSearchParams, "get">;

export function pollPageNumber(value: string | null) {
  return value && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;
}

// 只携带站内列表需要的参数，三个列表的分页互不覆盖。
function listParams(params: Params) {
  const query = new URLSearchParams();
  const status = params.get("status");
  if (status === "archived" || status === "all") query.set("status", status);
  const pollStatus = params.get("pollStatus");
  if (pollStatus === "archived" || pollStatus === "true") query.set("pollStatus", pollStatus);
  for (const key of ["page", "mixedPage", "pollPage"]) {
    const page = pollPageNumber(params.get(key));
    if (page > 1) query.set(key, String(page));
  }
  return query;
}

export function pollSource(params: Params, from: "announcements" | "polls") {
  const query = listParams(params);
  query.set("from", from);
  return query.toString();
}

export function pollReturn(params: Params) {
  const query = listParams(params);
  const mixed = params.get("from") === "announcements";
  if (!mixed) query.set("polls", "1");
  return "/announcements" + (query.size ? "?" + query : "") + (mixed ? "#polls" : "");
}

export function navigatePolls(page: number, status?: string) {
  const url = new URL(window.location.href);
  const key = status === undefined ? "mixedPage" : "pollPage";
  if (page > 1) url.searchParams.set(key, String(page));
  else url.searchParams.delete(key);
  if (status === "false") url.searchParams.delete("pollStatus");
  else if (status !== undefined) url.searchParams.set("pollStatus", status);
  window.history.replaceState(null, "", url);
  if (status === undefined) document.getElementById("polls")?.scrollIntoView();
  else window.scrollTo(0, 0);
}
