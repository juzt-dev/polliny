import { cloneElement, type ReactElement } from "react";

type ControlProps = {
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling";
};

/**
 * Labelled form field. `children` is the input element; the caller passes its `id`
 * (same as the `id` prop here) and `className="pl-input"`.
 *
 * The input is described by the unit (`${id}-unit`), the hint (`${id}-hint`) and the error
 * (`${id}-error`) when they are shown, and gets `aria-invalid` while there is an error unless
 * the caller set `aria-invalid` itself.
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
  children: ReactElement<ControlProps>;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const unitId = suffix ? `${id}-unit` : undefined;
  const own = children.props;
  const describedBy = [own["aria-describedby"], unitId, hintId, errorId].filter(Boolean).join(" ") || undefined;
  const control = cloneElement(children, {
    "aria-describedby": describedBy,
    "aria-invalid": own["aria-invalid"] ?? (error ? true : undefined),
  });

  return (
    <div className="pl-field">
      <label htmlFor={id} className="pl-field__label">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="pl-field__hint">
          {hint}
        </p>
      )}
      {suffix ? (
        <div className="pl-input-suffix">
          {control}
          <span id={unitId} className="muted">
            {suffix}
          </span>
        </div>
      ) : (
        control
      )}
      {error && (
        <p id={errorId} role="alert" className="pl-field__error">
          {error}
        </p>
      )}
    </div>
  );
}
