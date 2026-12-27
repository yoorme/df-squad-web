"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { Modal } from "@/components/ui/Modal";

// ============ 从战队图标取色生成主题（网页版「动态取色」） ============
//
// 安卓 App 在 Android 12+ 使用 Material You：从手机壁纸取种子色，用 HCT 算法
// 生成整套 M3 色彩角色。网页拿不到壁纸，因此以「战队图标」作为种子色源：
//   1. 读取 /favicon.ico（即管理后台上传的战队图标）
//   2. 在 canvas 中统计像素，选出「占比较多且饱和」的主色调作为种子色
//   3. 调用 Material 官方库（@material/material-color-utilities，与安卓端同源算法）
//      生成浅色/深色两套 M3 色彩角色
//   4. 写入 CSS 变量，覆盖 globals.css 中的静态回退配色
//
// 取色失败（图标是黑白灰、图像读取失败等）时不做任何覆盖，
// 页面保持 globals.css 里的静态配色（= App 的回退配色）。

const STORAGE_KEY = "squad-theme-vars";

type Vars = Record<string, string>;
export interface CachedTheme {
  /** 图标版本号：与 SiteSetting.iconUpdatedAt 对应，图标更换后自动重算 */
  v: number;
  /** 提取出的种子色（十六进制，仅用于排查/展示） */
  seed: string;
  color?: string;
  vars: { light: Vars; dark: Vars };
}

// M3 色彩角色 → CSS 变量名（与 globals.css 的令牌一一对应）
const ROLE_TO_VAR: Record<string, string> = {
  primary: "--md-sys-color-primary",
  onPrimary: "--md-sys-color-on-primary",
  primaryContainer: "--md-sys-color-primary-container",
  onPrimaryContainer: "--md-sys-color-on-primary-container",
  secondary: "--md-sys-color-secondary",
  onSecondary: "--md-sys-color-on-secondary",
  secondaryContainer: "--md-sys-color-secondary-container",
  onSecondaryContainer: "--md-sys-color-on-secondary-container",
  tertiary: "--md-sys-color-tertiary",
  onTertiary: "--md-sys-color-on-tertiary",
  tertiaryContainer: "--md-sys-color-tertiary-container",
  onTertiaryContainer: "--md-sys-color-on-tertiary-container",
  error: "--md-sys-color-error",
  onError: "--md-sys-color-on-error",
  errorContainer: "--md-sys-color-error-container",
  onErrorContainer: "--md-sys-color-on-error-container",
  background: "--md-sys-color-background",
  surface: "--md-sys-color-surface",
  surfaceDim: "--md-sys-color-surface-dim",
  surfaceBright: "--md-sys-color-surface-bright",
  surfaceContainerLowest: "--md-sys-color-surface-container-lowest",
  surfaceContainerLow: "--md-sys-color-surface-container-low",
  surfaceContainer: "--md-sys-color-surface-container",
  surfaceContainerHigh: "--md-sys-color-surface-container-high",
  surfaceContainerHighest: "--md-sys-color-surface-container-highest",
  onSurface: "--md-sys-color-on-surface",
  onSurfaceVariant: "--md-sys-color-on-surface-variant",
  outline: "--md-sys-color-outline",
  outlineVariant: "--md-sys-color-outline-variant",
  inverseSurface: "--md-sys-color-inverse-surface",
  inverseOnSurface: "--md-sys-color-inverse-on-surface",
  inversePrimary: "--md-sys-color-inverse-primary",
};

/**
 * 从图标中提取种子色。
 *
 * 使用 Material You 官方取色流程（与安卓端从壁纸取色完全同一套）：
 * 1. 逐像素转 ARGB（跳过半透明以下像素）
 * 2. QuantizerCelebi 量化：把上万像素归并成若干代表性色簇
 * 3. Score 打分：按「色簇占比 + 彩度」排序，并剔除近黑/近白的无彩色
 * 取评分最高者为种子色。
 *
 * 早前版本用自实现的「饱和度加权投票」，在深色底 + 亮色点缀的图标上
 * 会选中面积很小但饱和度极高的近黑像素（实测取到 #0a1628），
 * 生成的主题发灰发黑，与图标观感不符；换用官方算法后取到图标的主色蓝 #57b1f3。
 *
 * 返回 ARGB 整数；取不到（如全透明）时返回 null。
 */
async function extractSeedArgb(iconVersion: number): Promise<number | null> {
  const img = new Image();
  img.src = `/favicon.ico?v=${iconVersion}`;
  // decode() 在 ICO 场景下各家浏览器支持度不一，失败则回退到 onload
  await new Promise<void>((resolve, reject) => {
    if (img.complete && img.naturalWidth > 0) return resolve();
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("图标加载失败"));
    // 主动触发一次 decode，能更早发现解码失败
    img.decode?.().then(() => resolve()).catch(() => {});
  });

  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || 32;
  canvas.height = img.naturalHeight || 32;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const { QuantizerCelebi, Score, argbFromRgb } = await import(
    "@material/material-color-utilities"
  );

  const pixels: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue; // 半透明以下不计入（多为图标留白区）
    pixels.push(argbFromRgb(data[i], data[i + 1], data[i + 2]));
  }
  if (pixels.length === 0) return null;

  const quantized = QuantizerCelebi.quantize(pixels, 128);
  const ranked = Score.score(quantized);
  return ranked.length > 0 ? ranked[0] : null;
}

/**
 * 生成主题并落盘缓存。
 * 使用 Material 官方 HCT 算法（与安卓端 Material You 同源），
 * 生成 SchemeTonalSpot（Material You 默认变体）的浅色/深色两套角色。
 */
async function buildTheme(iconVersion: number, color: string): Promise<CachedTheme | null> {
  const seedArgb = color === "team" ? await extractSeedArgb(iconVersion) :
    PRESETS.find(preset => preset.id === color)?.seed ?? null;
  if (seedArgb === null) return null;
  const { Hct, SchemeTonalSpot, hexFromArgb } = await import(
    "@material/material-color-utilities"
  );
  const hct = Hct.fromInt(seedArgb);

  const buildVars = (dark: boolean): Vars => {
    const scheme = new SchemeTonalSpot(hct, dark, 0);
    const vars: Vars = {};
    for (const [role, cssVar] of Object.entries(ROLE_TO_VAR)) {
      const argb = (scheme as unknown as Record<string, number>)[role];
      if (typeof argb === "number") vars[cssVar] = hexFromArgb(argb);
    }
    return vars;
  };

  const theme: CachedTheme = {
    v: iconVersion, color,
    seed: hexFromArgb(seedArgb),
    vars: { light: buildVars(false), dark: buildVars(true) },
  };
  return theme;
}

// 与 Android ThemePreset 的种子相同。经典蓝始终使用静态令牌。
const PRESETS = [
  { id: "classic", name: "经典蓝", seed: 0xff1a73e8 },
  { id: "bamboo", name: "青竹绿", seed: 0xff41963f },
  { id: "lake", name: "湖水青", seed: 0xff008f99 },
  { id: "dusk", name: "暮光紫", seed: 0xff8553c9 },
  { id: "rose", name: "玫瑰红", seed: 0xffca3c63 },
  { id: "amber", name: "琥珀橙", seed: 0xffe57b13 },
];
const MODES = [
  { id: "auto", name: "跟随系统", icon: "contrast" },
  { id: "light", name: "浅色", icon: "sun" },
  { id: "dark", name: "深色", icon: "moon" },
] as const;
type Preferences = { mode: typeof MODES[number]["id"]; color: string; docked: boolean };
const KEY = "mmr-appearance";
const Appearance = createContext<{
  prefs: Preferences;
  update: (patch: Partial<Preferences>) => void;
  fromIcon: boolean;
} | null>(null);

function observe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}
function readPrefs() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
function parsePrefs(raw: string | null, fromIcon: boolean): Preferences {
  let p: Partial<Preferences> = {};
  try { p = JSON.parse(raw || "{}") || {}; } catch { /* use defaults */ }
  return {
    mode: MODES.find(m => m.id === p.mode)?.id ?? "auto",
    color: PRESETS.find(c => c.id === p.color)?.id ?? (fromIcon ? "team" : "classic"),
    docked: p.docked === true,
  };
}

function readCache(version: number, color: string) {
  try {
    const cached: CachedTheme = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (cached?.v === version && (cached.color || "team") === color &&
        cached.vars?.dark && cached.vars.light) return cached;
  } catch { /* cache miss */ }
  return null;
}

export function ThemeFromIcon({ iconVersion, fromIcon, children }: {
  iconVersion: number; fromIcon: boolean; children: ReactNode;
}) {
  const raw = useSyncExternalStore(observe, readPrefs, () => null);
  const [privatePrefs, setPrivatePrefs] = useState<Preferences | null>(null);
  const prefs = privatePrefs ?? parsePrefs(raw, fromIcon);
  const { color, mode, docked } = prefs;
  function update(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      window.dispatchEvent(new Event("storage"));
    } catch { setPrivatePrefs(next); }
  }
  useEffect(() => {
    document.documentElement.dataset.dock = String(docked);
  }, [docked]);
  useEffect(() => {
    let cancelled = false;
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    let current = readCache(iconVersion, color);
    const apply = () => {
      const scheme = mode === "auto" ? (media.matches ? "dark" : "light") : mode;
      root.dataset.mode = scheme;
      const vars = current?.vars[scheme];
      for (const name of Object.values(ROLE_TO_VAR)) {
        const value = vars?.[name];
        if (value && /^#[0-9a-f]{6}$/i.test(value)) root.style.setProperty(name, value);
        else root.style.removeProperty(name);
      }
      const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (meta) meta.content = vars?.["--md-sys-color-background"] || (scheme === "dark" ? "#121214" : "#f5f6fa");
    };
    if (current || color === "classic") apply();
    else {
      buildTheme(iconVersion, color).then(theme => {
        if (cancelled) return;
        current = theme;
        if (theme) {
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(theme)); } catch { /* private browsing */ }
        }
        apply();
      }).catch(() => { if (!cancelled) apply(); });
    }
    media.addEventListener("change", apply);
    return () => { cancelled = true; media.removeEventListener("change", apply); };
  }, [color, mode, iconVersion]);
  return <Appearance.Provider value={{ prefs, update, fromIcon }}>{children}</Appearance.Provider>;
}

export function AppearanceButton({ label = false }: { label?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={label ? "md-btn appearance-link" : "md-icon-btn appearance-toggle"}
      aria-label="外观设置" title="外观设置" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <MaterialIcon name="palette" size={21}/>{label && "外观设置"}
    </button>
    <Modal open={open} onClose={() => setOpen(false)} title="外观设置" maxWidth="470px"
      footer={<button className="md-btn md-btn-filled" onClick={() => setOpen(false)}>完成</button>}>
      <AppearanceSettings />
    </Modal>
  </>;
}

function AppearanceSettings() {
  const { prefs, update, fromIcon } = useContext(Appearance)!;
  return <div className="appearance">
    <fieldset>
      <legend>明暗模式</legend>
      <div className="theme-choices">
        {MODES.map(m => <button key={m.id} type="button" aria-pressed={prefs.mode === m.id}
          onClick={() => update({mode:m.id})}>
          <MaterialIcon name={m.icon} size={19}/>{m.name}
        </button>)}
      </div>
    </fieldset>
    <fieldset>
      <legend>主题配色</legend>
      <div className="theme-choices colors">
        {fromIcon && <button type="button" className="team-color" aria-pressed={prefs.color === "team"}
          onClick={() => update({color:"team"})}>
          <MaterialIcon name="shield" size={20}/>战队图标取色
          {prefs.color === "team" && <MaterialIcon name="check" size={18}/>}
        </button>}
        {PRESETS.map(p => <button type="button" key={p.id} aria-pressed={prefs.color === p.id}
          onClick={() => update({color:p.id})}>
          <span style={{background:"#"+p.seed.toString(16).slice(2)}}>
            {prefs.color === p.id && <MaterialIcon name="check" size={18}/>}
          </span>{p.name}
        </button>)}
      </div>
    </fieldset>
    <button type="button" className="dock-control" role="switch" aria-checked={!prefs.docked}
      onClick={() => update({docked:!prefs.docked})}>
      手机悬浮底栏 <span aria-hidden />
    </button>
    <p>外观偏好保存在当前浏览器中。</p>
  </div>;
}
