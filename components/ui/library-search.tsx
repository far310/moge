"use client";
import { Label, SearchField } from "@heroui/react";

export function LibrarySearch({
  value,
  onChange,
  label,
  placeholder,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  autoFocus?: boolean;
}) {
  return (
    <SearchField
      name="library-search"
      value={value}
      onChange={onChange}
      className="mg-search"
      autoFocus={autoFocus}
      onClear={() => onChange("")}
    >
      <Label className="sr-only">{label}</Label>
      <SearchField.Group>
        <SearchField.SearchIcon />
        <SearchField.Input placeholder={placeholder} />
        <SearchField.ClearButton aria-label={`清除${label}`} />
      </SearchField.Group>
    </SearchField>
  );
}
