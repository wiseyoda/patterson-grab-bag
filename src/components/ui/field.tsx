"use client";

import { useId, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/lib/cn";

const CONTROL =
  "w-full rounded-control border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-faint/70 transition-[border-color,box-shadow] duration-150 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-accent/20 aria-invalid:border-berry aria-invalid:focus-visible:ring-berry/20";

interface FieldShellProps {
  readonly label: string;
  /** Marks the field as skippable, next to its label. */
  readonly optional?: boolean;
  readonly hint?: ReactNode;
  readonly error?: string | undefined;
  readonly className?: string | undefined;
  /** Hides the label visually while keeping it for screen readers. */
  readonly hideLabel?: boolean;
  readonly children: (wiring: {
    id: string;
    "aria-invalid": true | undefined;
    "aria-describedby": string | undefined;
  }) => ReactNode;
}

/** Label, control, hint and error message, wired together for assistive technology. */
function FieldShell({
  label,
  optional,
  hint,
  error,
  className,
  hideLabel,
  children,
}: FieldShellProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ");

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className={cn("text-sm font-medium text-ink", hideLabel && "sr-only")}>
        {label}
        {optional ? <span className="font-normal text-ink-faint"> (optional)</span> : null}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy === "" ? undefined : describedBy,
      })}
      {error ? (
        <p id={errorId} className="text-sm text-berry">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="text-sm text-ink-faint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type SharedFieldProps = Pick<
  FieldShellProps,
  "label" | "optional" | "hint" | "error" | "hideLabel"
> & {
  /** Classes for the wrapper (layout). Use `controlClassName` for the control itself. */
  readonly className?: string;
  readonly controlClassName?: string;
};

export type TextFieldProps = SharedFieldProps & Omit<ComponentProps<"input">, "className" | "id">;

export function TextField({
  label,
  optional,
  hint,
  error,
  hideLabel,
  className,
  controlClassName,
  ...input
}: TextFieldProps) {
  return (
    <FieldShell {...{ label, optional, hint, error, hideLabel, className }}>
      {(wiring) => (
        <input {...input} {...wiring} className={cn(CONTROL, "h-11", controlClassName)} />
      )}
    </FieldShell>
  );
}

export type TextAreaFieldProps = SharedFieldProps &
  Omit<ComponentProps<"textarea">, "className" | "id">;

export function TextAreaField({
  label,
  optional,
  hint,
  error,
  hideLabel,
  className,
  controlClassName,
  ...textarea
}: TextAreaFieldProps) {
  return (
    <FieldShell {...{ label, optional, hint, error, hideLabel, className }}>
      {(wiring) => (
        <textarea
          {...textarea}
          {...wiring}
          className={cn(CONTROL, "min-h-24 resize-y py-2.5 leading-relaxed", controlClassName)}
        />
      )}
    </FieldShell>
  );
}

export type SelectFieldProps = SharedFieldProps &
  Omit<ComponentProps<"select">, "className" | "id">;

export function SelectField({
  label,
  optional,
  hint,
  error,
  hideLabel,
  className,
  controlClassName,
  children,
  ...select
}: SelectFieldProps) {
  return (
    <FieldShell {...{ label, optional, hint, error, hideLabel, className }}>
      {(wiring) => (
        <select {...select} {...wiring} className={cn(CONTROL, "h-11 pr-8", controlClassName)}>
          {children}
        </select>
      )}
    </FieldShell>
  );
}

interface FormMessageProps {
  readonly children: ReactNode;
  readonly tone?: "error" | "info";
  readonly className?: string;
}

/** A message about the form as a whole, announced when it appears. */
export function FormMessage({ children, tone = "error", className }: FormMessageProps) {
  if (children === undefined || children === null || children === "") return null;
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-control px-3 py-2 text-sm",
        tone === "error" ? "bg-berry-wash text-berry" : "bg-accent-wash text-ink",
        className,
      )}
    >
      {children}
    </p>
  );
}
