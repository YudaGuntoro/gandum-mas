import React, { ReactNode } from "react";

interface ButtonProps {
  children: ReactNode; // Button text or content
  size?: "sm" | "md"; // Button size
  variant?: "primary" | "outline"; // Button variant
  startIcon?: ReactNode; // Icon before the text
  endIcon?: ReactNode; // Icon after the text
  onClick?: () => void; // Click handler
  disabled?: boolean; // Disabled state
  className?: string; // Disabled state
}

const Button: React.FC<ButtonProps> = ({
  children,
  size = "md",
  variant = "primary",
  startIcon,
  endIcon,
  onClick,
  className = "",
  disabled = false,
}) => {
  // Size Classes
  const sizeClasses = {
    sm: "px-4 py-3 text-sm",
    md: "px-5 py-3.5 text-sm",
  };

  // Variant Classes
  const variantClasses = {
    primary:
      "bg-brand-500 text-white shadow-theme-xs hover:bg-brand-600 disabled:bg-brand-300",
    outline:
      "bg-white text-brand-700 ring-1 ring-inset ring-brand-400 hover:bg-brand-50 dark:bg-gray-900 dark:text-brand-300 dark:ring-brand-500 dark:hover:bg-brand-500/10",
  };

  return (
    <button
      type="button"
      className={`inline-flex min-h-11 shrink-0 items-center justify-center font-medium gap-2 rounded-lg transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${className} ${
        sizeClasses[size]
      } ${variantClasses[variant]} ${
        disabled ? "cursor-not-allowed opacity-50" : ""
      }`}
      onClick={onClick}
      disabled={disabled}
    >
      {startIcon && <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center [&>svg]:size-full [&>svg]:shrink-0">{startIcon}</span>}
      {children}
      {endIcon && <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center [&>svg]:size-full [&>svg]:shrink-0">{endIcon}</span>}
    </button>
  );
};

export default Button;
