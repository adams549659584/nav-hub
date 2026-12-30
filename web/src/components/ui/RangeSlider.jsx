import React, { useId } from 'react';

/**
 * 可访问滑块控件（WCAG H44）
 * 将 <label htmlFor> 与 <input type="range"> 关联，并通过 aria-valuetext 暴露格式化数值。
 */
export default function RangeSlider({
  id,
  label,
  value,
  min,
  max,
  step,
  onChange,
  valueText,
  className = '',
  style,
  inputClassName = 'setting-range',
  children,
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const formattedValue = valueText ?? String(value);

  return (
    <div className={`slider-item ${className}`.trim()} style={style}>
      <div className="slider-label">
        <label htmlFor={inputId}>{label}</label>
        <span aria-hidden="true">{formattedValue}</span>
      </div>
      <input
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={onChange}
        aria-valuetext={formattedValue}
        className={inputClassName}
      />
      {children}
    </div>
  );
}
