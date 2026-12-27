import React, { forwardRef, useEffect, useId, useRef, useState } from "react";
import { AppIcon } from "./AppIcon";
import { IconSearch, IconX } from "@tabler/icons-react";
import { NativeInput, NativeTextArea, NativeSelect, Pressable } from "./Controls";
import "./fields.scss";

let nextId = 0;
export const uniqueId = () => `ui-${++nextId}`;

type FieldProps = {
  id?: string;
  className?: string;
  formItemClassName?: string;
  labelText?: React.ReactNode;
  hideLabel?: boolean;
  helperText?: React.ReactNode;
  addonAfter?: React.ReactNode;
  invalid?: boolean | object;
  invalidText?: string | { message?: unknown };
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
};

const classes = (...names: (string | false | undefined)[]) =>
  names.filter(Boolean).join(" ") || undefined;

function useField<Props extends FieldProps>(props: Props) {
  const generated = useId();
  const {
    id = generated,
    className,
    formItemClassName,
    labelText,
    hideLabel,
    helperText,
    invalid,
    invalidText,
    addonAfter,
    "aria-describedby": describedBy,
    ...rest
  } = props;
  // React Hook Form can return a nested error for untyped form fields.
  const message =
    typeof invalidText === "string" ? invalidText : invalidText?.message;
  const error = invalid && typeof message === "string" ? message : undefined;
  const control = {
    ...rest,
    id,
    "aria-invalid": invalid ? true : props["aria-invalid"],
    "aria-describedby": classes(
      describedBy,
      !!helperText && `${id}-hint`,
      !!error && `${id}-error`
    ),
  };
  return {
    control,
    className: classes("ui-form-item", className, formItemClassName),
    label: labelText && (
      <label
        className={hideLabel ? "ui-field-hidden" : "ui-label"}
        htmlFor={id}
      >
        {labelText}
      </label>
    ),
    addon: addonAfter && (
      <div className="ui-input-addon-after">{addonAfter}</div>
    ),
    message: (
      <>
        {helperText && (
          <div id={`${id}-hint`} className="ui-field-hint">
            {helperText}
          </div>
        )}
        {error && (
          <div role="alert" id={`${id}-error`} className="ui-field-error">
            {error}
          </div>
        )}
      </>
    ),
  };
}

type FieldLayout = Omit<ReturnType<typeof useField>, "control">;

function Field({
  className,
  label,
  children,
  addon,
  message,
  ...props
}: React.PropsWithChildren<
  FieldLayout & React.HTMLAttributes<HTMLDivElement>
>) {
  return (
    <div className={className} {...props}>
      {label}
      {addon ? (
        <div className="ui-input-wrapper">
          {children}
          {addon}
        </div>
      ) : (
        children
      )}
      {message}
    </div>
  );
}

// Composite controls (date picker, react-select, etc.) own their input and ref.
export function Input({
  children,
  ...props
}: React.PropsWithChildren<FieldProps>) {
  const { control, ...field } = useField(props);
  const labelId = props.labelText ? `${control.id}-label` : undefined;
  return (
    <Field
      {...field}
      role="group"
      aria-labelledby={labelId}
      aria-describedby={control["aria-describedby"]}
      label={
        labelId && (
          <div
            className={props.hideLabel ? "ui-field-hidden" : "ui-label"}
            id={labelId}
          >
            {props.labelText}
          </div>
        )
      }
    >
      {children}
    </Field>
  );
}

export function InputGroup({
  labelText,
  helperText,
  className,
  children,
}: React.PropsWithChildren<FieldProps>) {
  const hint = useId();
  return (
    <fieldset
      className={classes("ui-input-group", className)}
      aria-describedby={helperText ? hint : undefined}
    >
      {labelText && <legend className="ui-label">{labelText}</legend>}
      {helperText && (
        <div className="ui-field-hint" id={hint}>
          {helperText}
        </div>
      )}
      <div className="ui-input-group-inside">{children}</div>
    </fieldset>
  );
}

type TextProps = FieldProps & React.ComponentPropsWithoutRef<"input">;

export const TextInput = forwardRef<HTMLInputElement, TextProps>(
  function TextInput(props, ref) {
    const { control, ...field } = useField(props);
    return (
      <Field {...field}>
        <NativeInput className="ui-text-input" {...control} ref={ref} />
      </Field>
    );
  }
);

type AreaProps = FieldProps & React.ComponentPropsWithoutRef<"textarea">;

export const TextArea = forwardRef<HTMLTextAreaElement, AreaProps>(
  function TextArea(props, ref) {
    const { control, ...field } = useField(props);
    return (
      <Field {...field}>
        <NativeTextArea className="ui-text-area" rows={4} {...control} ref={ref} />
      </Field>
    );
  }
);

type SelectProps = FieldProps &
  React.ComponentPropsWithoutRef<"select"> & {
    placeholder?: string;
  };

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  function Select({ placeholder, children, ...props }, ref) {
    const { control, ...field } = useField(props);
    return (
      <Field {...field}>
        <NativeSelect className="ui-select-input" {...control} ref={ref}>
          {placeholder && (
            <option value="" disabled hidden>
              {placeholder}
            </option>
          )}
          {children}
        </NativeSelect>
      </Field>
    );
  }
);

type OptionProps = React.ComponentPropsWithoutRef<"option"> & {
  text: string | number;
};

export function SelectItem({ text, ...props }: OptionProps) {
  return <option {...props}>{text}</option>;
}

type NumberProps = Omit<TextProps, "onChange"> & {
  onChange?: (
    event: React.ChangeEvent<HTMLInputElement>,
    value: number
  ) => void;
};

export const NumberInput = forwardRef<HTMLInputElement, NumberProps>(
  function NumberInput({ value, onChange, ...props }, ref) {
    return (
      <TextInput
        {...props}
        type="number"
        inputMode={
          props.step === "any" || Number(props.step) % 1 ? "decimal" : "numeric"
        }
        value={Number.isNaN(value) ? "" : value}
        onChange={(event) =>
          onChange?.(event, event.currentTarget.valueAsNumber)
        }
        ref={ref}
      />
    );
  }
);

type ChoiceProps = Omit<React.ComponentPropsWithoutRef<"input">, "onChange"> & {
  labelText: React.ReactNode;
  wrapperClassName?: string;
  onChange?: (
    event: React.ChangeEvent<HTMLInputElement>,
    checked: boolean
  ) => void;
};

const Choice = forwardRef<HTMLInputElement, ChoiceProps>(function Choice(
  { labelText, wrapperClassName, className, onChange, ...props },
  ref
) {
  const id = useId();
  return (
    <label
      className={classes("ui-choice", wrapperClassName, className)}
      title={props.title}
    >
      <NativeInput
        id={id}
        {...props}
        ref={ref}
        onChange={(event) => onChange?.(event, event.currentTarget.checked)}
      />
      <span>{labelText}</span>
    </label>
  );
});

export const Checkbox = forwardRef<HTMLInputElement, ChoiceProps>(
  function Checkbox(props, ref) {
    return <Choice {...props} type="checkbox" ref={ref} />;
  }
);

export const RadioButton = forwardRef<HTMLInputElement, ChoiceProps>(
  function RadioButton(props, ref) {
    return <Choice {...props} type="radio" ref={ref} />;
  }
);

type SliderProps = TextProps & {
  min: number;
  max: number;
  minLabel?: string;
  maxLabel?: string;
  hideTextInput?: boolean;
  fullWidth?: boolean;
};

export function Slider({
  hideTextInput,
  fullWidth,
  minLabel,
  maxLabel,
  ...props
}: SliderProps) {
  const { control, ...field } = useField(props);
  return (
    <Field {...field}>
      <div className="ui-slider" data-full-width={fullWidth}>
        <span aria-hidden="true">
          {props.min}
          {minLabel}
        </span>
        <NativeInput
          {...control}
          type="range"
          aria-valuetext={maxLabel ? `${control.value} ${maxLabel}` : undefined}
        />
        <span aria-hidden="true">
          {props.max}
          {maxLabel}
        </span>
        {!hideTextInput && (
          <output htmlFor={control.id}>{control.value}</output>
        )}
      </div>
    </Field>
  );
}

type SearchProps = Omit<TextProps, "onChange" | "value"> & {
  value?: string;
  closeButtonLabelText?: string;
  onChange: (
    event:
      | React.ChangeEvent<HTMLInputElement>
      | React.MouseEvent<HTMLButtonElement>,
    value: string
  ) => void;
};

export function Search({
  closeButtonLabelText = "Suche leeren",
  value = "",
  onChange,
  ...props
}: SearchProps) {
  // The sidebar debounces URL updates. Keep typing responsive between updates.
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const input = useRef<HTMLInputElement>(null);
  const { control, ...field } = useField({
    ...props,
    labelText: props.labelText || props.placeholder || "Suche",
    hideLabel: props.hideLabel ?? !props.labelText,
  });
  return (
    <Field {...field}>
      <div className="ui-search">
        <AppIcon icon={IconSearch} />
        <NativeInput
          embedded
          {...control}
          ref={input}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          value={draft}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            onChange(event, event.currentTarget.value);
          }}
        />
        {draft && (
          <Pressable
            className="ui-search-close"
            type="button"
            aria-label={closeButtonLabelText}
            disabled={props.disabled}
            onClick={(event) => {
              setDraft("");
              onChange(event, "");
              input.current?.focus();
            }}
          >
            <AppIcon icon={IconX} />
          </Pressable>
        )}
      </div>
    </Field>
  );
}
