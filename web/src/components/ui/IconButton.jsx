import React from 'react';

/**
 * 可访问图标按钮（WCAG ARIA14）
 * 强制要求非空 label 用于 aria-label，并为装饰性子图标标记 aria-hidden="true"。
 */
export default function IconButton({
  label,
  title,
  className = '',
  children,
  ...rest
}) {
  if (import.meta.env?.DEV && (!label || !String(label).trim())) {
    console.error('IconButton requires a non-empty `label` prop for accessibility.');
  }

  const decorativeChildren = children
    ? React.Children.map(children, (child) =>
        React.isValidElement(child)
          ? React.cloneElement(child, {
              'aria-hidden': child.props['aria-hidden'] ?? true,
            })
          : child
      )
    : null;

  return (
    <button
      type="button"
      className={className || undefined}
      aria-label={label}
      title={title ?? label}
      {...rest}
    >
      {decorativeChildren}
    </button>
  );
}
