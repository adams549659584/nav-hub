import React, { useId } from 'react';

/**
 * 可访问表单字段包装器（WCAG H44）
 * 使用 React useId() 生成稳定 ID，自动将 <label htmlFor> 与控件关联，
 * 并支持视觉隐藏标签（.sr-only）和通过 aria-describedby 关联的辅助说明。
 */
export default function FormField({
  id,
  label,
  srOnlyLabel = false,
  labelClassName = '',
  hint,
  hintClassName = '',
  className = '',
  style,
  children,
}) {
  const generatedId = useId();
  const childId = React.isValidElement(children) ? children.props.id : undefined;
  const fieldId = id || childId || generatedId;
  const hintId = hint ? `${fieldId}-hint` : undefined;

  const computedLabelClass = [srOnlyLabel ? 'sr-only' : '', labelClassName]
    .filter(Boolean)
    .join(' ');

  let control = children;
  if (typeof children === 'function') {
    control = children({ id: fieldId, describedBy: hintId });
  } else if (React.isValidElement(children)) {
    const existingDescribedBy = children.props['aria-describedby'];
    const mergedDescribedBy = [existingDescribedBy, hintId].filter(Boolean).join(' ') || undefined;
    control = React.cloneElement(children, {
      id: fieldId,
      ...(mergedDescribedBy ? { 'aria-describedby': mergedDescribedBy } : {}),
    });
  }

  return (
    <div className={className || undefined} style={style}>
      <label htmlFor={fieldId} className={computedLabelClass || undefined}>
        {label}
      </label>
      {hint && (
        <p id={hintId} className={hintClassName || undefined}>
          {hint}
        </p>
      )}
      {control}
    </div>
  );
}
