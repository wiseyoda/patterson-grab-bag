"use client";

import Link from "next/link";
import type { Route } from "next";
import type { ComponentProps, ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { cn } from "@/lib/cn";

import { Spinner } from "./spinner";

export type ButtonVariant = "primary" | "soft" | "secondary" | "quiet" | "danger";
export type ButtonSize = "md" | "sm";

const BASE =
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap transition-colors duration-150 select-none disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent-hover",
  // A primary action repeated down a list: tinted instead of solid, so the column stays calm.
  soft: "bg-accent-wash text-accent hover:bg-accent/15",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-sunken",
  quiet: "text-ink-soft hover:bg-sunken hover:text-ink",
  danger: "bg-berry text-on-accent hover:bg-berry-hover",
};

// "md" is 44px tall, the minimum comfortable touch target.
const SIZES: Record<ButtonSize, string> = {
  md: "min-h-11 px-4 text-[0.9375rem]",
  sm: "min-h-9 px-3 text-sm",
};

export function buttonClasses(
  variant: ButtonVariant = "primary",
  size: ButtonSize = "md",
  className?: string,
): string {
  return cn(BASE, VARIANTS[variant], SIZES[size], className);
}

export interface ButtonProps extends ComponentProps<"button"> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  /** Shows a spinner and blocks further presses while work is in flight. */
  readonly pending?: boolean;
  readonly icon?: ReactNode;
}

export function Button({
  variant,
  size,
  pending = false,
  icon,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled === true || pending}
      aria-busy={pending || undefined}
      className={buttonClasses(variant, size, className)}
    >
      {pending ? <Spinner /> : icon}
      {children}
    </button>
  );
}

/** A submit button that shows progress while its form's action runs. */
export function SubmitButton({ pending, ...props }: Omit<ButtonProps, "type">) {
  const status = useFormStatus();
  return <Button {...props} type="submit" pending={pending === true || status.pending} />;
}

interface ButtonLinkProps extends Omit<ComponentProps<"a">, "href"> {
  readonly href: Route | (string & {});
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly icon?: ReactNode;
  /** Use a plain anchor: for `mailto:`, `sms:` and other links the router must not handle. */
  readonly external?: boolean;
}

/** A link that looks like a button, for navigation rather than actions. */
export function ButtonLink({
  href,
  variant,
  size,
  icon,
  external = false,
  className,
  children,
  ...props
}: ButtonLinkProps) {
  const classes = buttonClasses(variant, size, className);
  if (external) {
    return (
      <a {...props} href={href} className={classes}>
        {icon}
        {children}
      </a>
    );
  }
  return (
    <Link {...props} href={href as Route} className={classes}>
      {icon}
      {children}
    </Link>
  );
}
