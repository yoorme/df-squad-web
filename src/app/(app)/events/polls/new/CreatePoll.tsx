"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { useToast } from "@/components/ui/Toast";
import { addDays, beijingDate, nextSaturday, pollDateFromParts, pollTimeFromParts } from "@/lib/poll-input";
import type { PollDetail, PollSlot } from "@/types/polls";
import { slotLabel, writePoll } from "../poll";
import styles from "../polls.module.css";

const digits = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);
const partDate = (date: string) => [
  date.slice(0, 4), String(Number(date.slice(5, 7))), String(Number(date.slice(8, 10))),
] as const;

// 新建与编辑共用：新建时默认预填下一个周六；添加后预填日期自动后移一天。
export function CreatePoll({ initial, source }: { initial?: PollDetail; source: string }) {
  const router = useRouter();
  const toast = useToast();
  const editing = !!initial;
  // 与表单状态一起冻结加载时的版本，避免 SWR 重新验证后表单仍是旧内容、
  // 却拿新快照提交，进而绕过服务端的并发编辑保护。
  const [expected] = useState(() => initial ? {
    title: initial.title,
    optionIds: initial.options.map(option => option.id),
  } : undefined);
  const [today] = useState(() => beijingDate());
  const [defaultDate] = useState(() => {
    if (initial?.options?.length) {
      const latest = initial.options.map(o => o.date).sort().slice(-1)[0];
      const next = addDays(latest, 1);
      if (next >= today && next.length === 10) return next;
    }
    return nextSaturday(today);
  });
  const initialTimed = initial?.options.find(o => o.time)?.time ?? null;
  const [title, setTitle] = useState(initial?.title ?? "");
  const [options, setOptions] = useState<PollSlot[]>(
    () => initial?.options.map(o => ({ date: o.date, time: o.time })) ?? [],
  );
  const [year, setYear] = useState(() => partDate(defaultDate)[0]);
  const [month, setMonth] = useState(() => partDate(defaultDate)[1]);
  const [day, setDay] = useState(() => partDate(defaultDate)[2]);
  const [specific, setSpecific] = useState(!!initialTimed);
  const [hour, setHour] = useState(initialTimed ? initialTimed.slice(0, 2) : "20");
  const [minute, setMinute] = useState(initialTimed ? initialTimed.slice(3, 5) : "00");
  const [saving, setSaving] = useState(false);
  const [viewMonth, setViewMonth] = useState<string | null>(null);
  const date = pollDateFromParts(year, month, day);
  const time = pollTimeFromParts(hour, minute);
  const calendarMonth = viewMonth ?? (date ? date.slice(0, 7) : today.slice(0, 7));

  function setDateValue(value: string) {
    if (!value) {
      setYear("");
      setMonth("");
      setDay("");
      return;
    }
    const [y, m, d] = value.split("-");
    setYear(y);
    setMonth(m);
    setDay(d);
  }

  function chooseDate(value: string) {
    setDateValue(value);
    if (!value) setViewMonth(null);
  }

  function add() {
    if (saving) return;
    if (!date) {
      const complete = year.length === 4 && month !== "" && day !== "";
      return toast(complete ? "请填写有效的日期" : "请填写完整的年月日", "warning");
    }
    if (date < beijingDate()) return toast("不能选择今天之前的日期", "warning");
    if (specific && !time) return toast("请输入有效的时、分（时 0-23，分 0-59）", "warning");
    const slot = { date, time: specific ? time : null };
    if (options.some(o => o.date === date && o.time === slot.time)) return toast("这个时间已添加", "warning");
    if (options.length >= 60) return toast("每题最多添加 60 个时间", "warning");
    setOptions([...options, slot].sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? ""))));
    const next = date >= "9999-12-31" ? "" : addDays(date, 1);
    setDateValue(next);
    setViewMonth(null);
  }

  async function save() {
    if (saving) return;
    if (!options.length) return toast("请至少添加一个时间", "warning");
    setSaving(true);
    try {
      const poll = editing && initial
        ? await writePoll("PATCH", { id: initial.id, title: title.trim(), options, expected: expected! })
        : await writePoll("POST", { title: title.trim(), options });
      toast(editing ? "已保存修改" : "已发起时间统计", "success");
      router.replace("/events/polls/" + poll.id + "?" + source);
    } catch (e) {
      toast(e instanceof Error ? e.message : editing ? "保存失败，请重试" : "发起失败，请重试", "error");
      setSaving(false);
    }
  }

  return (
    <>
      <div className={`md-card ${styles.panel}`}>
        <label className="md-label" htmlFor="poll-title">标题（选填）</label>
        <input className="md-input" id="poll-title" value={title} maxLength={80} disabled={saving}
          onChange={e => setTitle(e.target.value)} placeholder="例如，周末训练赛哪天有空？"/>
        <p className={styles.hint}>留空将按候选日期自动命名，如「11.27时间统计」「11.27-11.29时间统计」</p>
      </div>
      <div className={styles.columns}>
        <form className={`md-card ${styles.panel}`} onSubmit={e => { e.preventDefault(); add(); }}>
          <fieldset disabled={saving}>
            <legend>候选时刻</legend>
            <div className="md-label" id="poll-date-label">日期（必填）</div>
            <div className={styles.dateRow} role="group" aria-labelledby="poll-date-label">
              <input className="md-input" aria-label="年" inputMode="numeric" placeholder="YYYY" autoComplete="off"
                maxLength={4} value={year} onChange={e => { setYear(digits(e.target.value, 4)); setViewMonth(null); }}/>
              <span aria-hidden>年</span>
              <input className="md-input" aria-label="月" inputMode="numeric" placeholder="MM" autoComplete="off"
                maxLength={2} value={month} onChange={e => { setMonth(digits(e.target.value, 2)); setViewMonth(null); }}/>
              <span aria-hidden>月</span>
              <input className="md-input" aria-label="日" inputMode="numeric" placeholder="DD" autoComplete="off"
                maxLength={2} value={day} onChange={e => { setDay(digits(e.target.value, 2)); setViewMonth(null); }}/>
              <span aria-hidden>日</span>
            </div>
            <p className={styles.hint}>仅可选择今天（{today}）及以后的日期，也可点下方日历选择；添加后自动预填下一天。</p>
            <DateGrid month={calendarMonth} today={today} date={date} dates={new Set(options.map(o => o.date))}
              onMonth={setViewMonth} onSelect={chooseDate}/>
            <div className={styles.toggleRow}>
              <button type="button" role="switch" aria-checked={specific} onClick={() => setSpecific(!specific)}>
                <span className="md-switch" data-checked={specific} aria-hidden/>
                指定具体时间
              </button>
              {specific && (
                <div className={styles.timeRow} role="group" aria-label="具体时间">
                  <input className="md-input" aria-label="时" inputMode="numeric" placeholder="HH" autoComplete="off"
                    maxLength={2} value={hour} onChange={e => setHour(digits(e.target.value, 2))}/>
                  <span aria-hidden>时</span>
                  <input className="md-input" aria-label="分" inputMode="numeric" placeholder="MM" autoComplete="off"
                    maxLength={2} value={minute} onChange={e => setMinute(digits(e.target.value, 2))}/>
                  <span aria-hidden>分</span>
                </div>
              )}
            </div>
            <button className="md-btn" type="submit">
              <MaterialIcon name="add" size={20}/>添加时间
            </button>
          </fieldset>
        </form>
        <section className={`md-card ${styles.panel}`}>
          <h2 aria-live="polite">已添加 {options.length} / 60</h2>
          {!options.length ? <p className="md-feed-meta">请至少添加一个时间。可以只选日期，也可以为同一天添加多个不同的时刻。</p> : (
            <ul className={styles.slots}>
              {options.map(slot => (
                <li key={slotLabel(slot)}>
                  {slotLabel(slot)}
                  <button className="md-icon-btn" disabled={saving} aria-label={"移除 " + slotLabel(slot)}
                    onClick={() => setOptions(options.filter(o => o !== slot))}>
                    <MaterialIcon name="close" size={19}/>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {editing && <p className={styles.hint}>移除已有候选时刻会同时删除该时刻下的投票。</p>}
          <button className="md-btn md-btn-filled" onClick={save} disabled={saving}>
            {saving ? (editing ? "保存中…" : "发起中…") : editing ? "保存修改" : "发起时间统计"}
          </button>
        </section>
      </div>
    </>
  );
}

function DateGrid({ month, today, date, dates, onMonth, onSelect }: {
  month: string; today: string; date: string; dates: Set<string>;
  onMonth: (v: string) => void; onSelect: (v: string) => void;
}) {
  // 始终按日历日期计算，浏览器本地时区不参与换算。
  const start = new Date(month + "-01T00:00:00Z");
  const first = (start.getUTCDay() + 6) % 7;
  const length = new Date(new Date(start).setUTCMonth(start.getUTCMonth() + 1, 0)).getUTCDate();
  const minMonth = today.slice(0, 7);
  function shift(delta: number) {
    const next = new Date(start);
    next.setUTCMonth(next.getUTCMonth() + delta);
    onMonth(next.toISOString().slice(0, 7));
  }

  return (
    <div role="group" aria-label="日期选择日历" className={styles.calendar}>
      <div className="month-tools">
        <button type="button" className="md-icon-btn" aria-label="上月" disabled={month <= minMonth} onClick={() => shift(-1)}>
          <MaterialIcon name="keyboard_arrow_right" style={{ transform: "rotate(180deg)" }}/>
        </button>
        <button type="button" className="md-btn md-btn-text" title="回到本月" onClick={() => onMonth(today.slice(0, 7))}>
          {start.getUTCFullYear()} 年 {start.getUTCMonth() + 1} 月
        </button>
        <button type="button" className="md-icon-btn" aria-label="下月" disabled={month === "9999-12"} onClick={() => shift(1)}>
          <MaterialIcon name="keyboard_arrow_right"/>
        </button>
      </div>
      <div className="md-month">
        {Array.from("一二三四五六日", day => <span key={day}>{day}</span>)}
        {Array.from({ length }, (_, i) => {
          const key = month + "-" + String(i + 1).padStart(2, "0");
          const past = key < today;
          return (
            <button type="button" key={key} aria-label={key} aria-pressed={key === date}
              aria-current={key === today ? "date" : undefined} data-match={dates.has(key)} disabled={past}
              style={i === 0 ? { gridColumnStart: first + 1 } : undefined}
              onClick={() => onSelect(date === key ? "" : key)}>
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
