"use client";
import { forwardRef, type ComponentProps, type ReactNode } from "react";
import {
  Checkbox,
  Description,
  FieldError,
  Input,
  Label,
  TextArea,
  TextField,
} from "@heroui/react";

export { SelectField as AdminSelect } from "@/components/ui/selection/select-field";

export const AdminField = forwardRef<
  HTMLInputElement,
  ComponentProps<typeof Input> & {
    label: string;
    note?: ReactNode;
    error?: string;
  }
>(function AdminField({ label, note, error, className = "", ...props }, ref) {
  return (
    <TextField
      className="adm-field"
      isInvalid={!!error}
      validationBehavior="aria"
      value={props.value === undefined ? undefined : String(props.value)}
      type={props.type}
      isReadOnly={props.readOnly}
      isRequired={props.required}
    >
      <Label>{label}</Label>
      <Input {...props} ref={ref} className={className} />
      {note && <Description>{note}</Description>}
      {error && <FieldError>{error}</FieldError>}
    </TextField>
  );
});
export const AdminTextArea = forwardRef<
  HTMLTextAreaElement,
  ComponentProps<typeof TextArea> & {
    label: string;
    note?: ReactNode;
    error?: string;
  }
>(function AdminTextArea(
  { label, note, error, className = "", ...props },
  ref,
) {
  return (
    <TextField
      className="adm-field"
      isInvalid={!!error}
      validationBehavior="aria"
      value={props.value === undefined ? undefined : String(props.value)}
      isReadOnly={props.readOnly}
      isRequired={props.required}
    >
      <Label>{label}</Label>
      <TextArea {...props} ref={ref} className={className} />
      {note && <Description>{note}</Description>}
      {error && <FieldError>{error}</FieldError>}
    </TextField>
  );
});
export function AdminCheckbox({
  label,
  note,
  ...props
}: ComponentProps<typeof Checkbox> & { label: string; note?: string }) {
  return (
    <Checkbox {...props} className="adm-checkbox">
      <Checkbox.Content>
        <Checkbox.Control>
          <Checkbox.Indicator />
        </Checkbox.Control>
        <span>{label}</span>
      </Checkbox.Content>
      {note && <Description>{note}</Description>}
    </Checkbox>
  );
}
