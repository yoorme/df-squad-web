"use client";

// M3 segmented button：用于列表页的状态筛选（即将进行 / 已结束 / 全部 等）
// 受控组件，选项为 { value, label }，与 M3 的 "selected" 状态层保持一致

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedFilterProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}

export function SegmentedFilter<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: SegmentedFilterProps<T>) {
  const index = options.findIndex(opt => opt.value === value);
  return (
    <div className="md-segmented" role="group" aria-label={ariaLabel}>
      {index >= 0 && options.length <= 3 && (
        <span aria-hidden className="segment-marker" style={{
          width: `${100 / options.length}%`,
          transform: `translateX(${index * 100}%)`,
        }} />
      )}
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            data-selected={selected}
            aria-pressed={selected}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
