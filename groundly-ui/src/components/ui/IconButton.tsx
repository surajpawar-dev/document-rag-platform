import type { ButtonHTMLAttributes, ReactNode } from "react";

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "title" | "aria-label"> {
  /** What the button does. Shown as its tooltip and read out by screen readers. */
  label: string;
  children: ReactNode;
}

/** A button that shows only an icon, with its label as the tooltip and the accessible name. */
export function IconButton({ label, children, className, ...props }: IconButtonProps) {
  return (
    <button type="button" title={label} aria-label={label} className={className ? `icon-button ${className}` : "icon-button"} {...props}>
      {children}
    </button>
  );
}
