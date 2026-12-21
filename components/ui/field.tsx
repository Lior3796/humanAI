import type { ComponentProps, ReactNode } from "react";
import { Input } from "./input";
import { Label } from "./label";

type FieldProps = ComponentProps<typeof Input> & {
  /** Ties the label to the input. */
  id: string;
  label: ReactNode;
  /** Shown at the end of the label row, like "שכחתי סיסמה" on the auth screen. */
  labelAction?: ReactNode;
  /** Error text under the field; also marks the input invalid. */
  error?: ReactNode;
  containerClassName?: string;
};

/** A `.lbl` label over a `.field` input, as on design/screens/01-auth.html. */
export function Field({
  id,
  label,
  labelAction,
  error,
  containerClassName,
  ...inputProps
}: FieldProps) {
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div data-slot="field" className={containerClassName}>
      {labelAction ? (
        <div className="flex items-start justify-between">
          <Label htmlFor={id}>{label}</Label>
          <span className="text-label font-normal">{labelAction}</span>
        </div>
      ) : (
        <Label htmlFor={id}>{label}</Label>
      )}
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId}
        {...inputProps}
      />
      {error ? (
        <p id={errorId} className="mt-1.5 text-label text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
