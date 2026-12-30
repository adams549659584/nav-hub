import React, { useId } from 'react';

/**
 * 可访问开关控件（WCAG ARIA16）
 * 渲染 role="switch" 与 aria-checked 状态，并通过 aria-labelledby 关联可见标签。
 */
export default function ToggleSwitch({
  id,
  label,
  checked,
  onChange,
  disabled = false,
  className = '',
}) {
  const generatedId = useId();
  const labelId = `${id || generatedId}-label`;

  return (
    <div className={`toggle-row ${className}`.trim()}>
      <span id={labelId}>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        className={`toggle-switch ${checked ? 'on' : 'off'}`}
        onClick={() => onChange(!checked)}
        disabled={disabled}
      >
        <div className="switch-handle" aria-hidden="true" />
      </button>
    </div>
  );
}
