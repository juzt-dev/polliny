export type ButtonVariant = "primary" | "secondary";
export type ButtonSize = "md" | "sm" | "xs";

/** Class string for a Polliny button; shared by `<Button>` and plain elements that need the look. */
export function buttonClass({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}): string {
  return ["pl-btn", `pl-btn--${variant}`, size !== "md" && `pl-btn--${size}`, className]
    .filter(Boolean)
    .join(" ");
}
