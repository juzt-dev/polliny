import type { ReactElement } from "react";

/**
 * Labelled form field. `children` is the input element; the caller passes its `id`
 * (same as the `id` prop here) and `className="pl-input"`.
 */
export function Field({
  id,
  label,
  hint,
  error,
  suffix,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  suffix?: string;
  children: ReactElement;
}) {
  return (
    <div className="pl-field">
      <label htmlFor={id} className="pl-field__label">
        {label}
      </label>
      {hint && <p className="pl-field__hint">{hint}</p>}
      {suffix ? (
        <div className="pl-input-suffix">
          {children}
          <span className="muted">{suffix}</span>
        </div>
      ) : (
        children
      )}
      {error && (
        <p role="alert" className="pl-field__error">
          {error}
        </p>
      )}
    </div>
  );
}
