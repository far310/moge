"use client";
import { forwardRef, type ComponentProps, type ReactNode } from "react";
import { cn } from "cn";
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

/** 后台文本、数值和地址字段使用统一边框，并保留 HeroUI 的校验提示。 */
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
      <Input
        {...props}
        ref={ref}
        className={cn(
          "min-h-10 rounded-md border border-(--adm-line) bg-(--adm-canvas) shadow-none focus:border-accent",
          className,
        )}
      />
      {note && <Description>{note}</Description>}
      {error && <FieldError>{error}</FieldError>}
    </TextField>
  );
});
/** 多行输入与单行字段统一视觉，行数由调用方按内容长度决定。 */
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
      <TextArea
        {...props}
        ref={ref}
        className={cn(
          "rounded-md border border-(--adm-line) bg-(--adm-canvas) shadow-none focus:border-accent",
          className,
        )}
      />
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
