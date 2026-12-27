"use client";

import { useEffect, useState } from "react";

export function useDeadline(time: string) {
  const [now, setNow] = useState<number>();
  const end = Date.parse(time);
  useEffect(() => {
    let handle: ReturnType<typeof setTimeout>;
    const update = () => {
      const current = Date.now();
      setNow(current);
      const left = end - current;
      if (left > 0) handle = setTimeout(update, left <= 60000 ? Math.min(left, 1000) : Math.min(left - 60000, 30000));
    };
    update();
    return () => clearTimeout(handle);
  }, [end]);
  if (!now || !Number.isFinite(end)) return null;
  const left = Math.ceil((end - now) / 1000);
  const days = Math.floor(left / 86400);
  const hours = Math.floor(left / 3600) % 24;
  const minutes = Math.floor(left / 60) % 60;
  const label = days ? `${days} 天 ${hours} 小时` : hours ? `${hours} 小时 ${minutes} 分` :
    minutes ? `${minutes} 分钟` : `${left} 秒`;
  return { closed: left <= 0, text: left <= 0 ? "报名已截止" : `距报名截止 ${label}` };
}

export function Deadline({ time }: { time: string }) {
  const deadline = useDeadline(time);
  return deadline ? <span className="md-feed-meta">{deadline.text}</span> : null;
}
