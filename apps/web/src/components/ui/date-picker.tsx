import { CalendarIcon } from "lucide-react";
import { useGT } from "gt-react";
import { type ComponentProps, useState } from "react";

import { useFormattingLocale } from "~/i18n/I18nProvider";
import { weekStartsOn } from "~/timestampFormat";

import { Button } from "./button";
import { Calendar } from "./calendar";
import { Popover, PopoverPopup, PopoverTrigger } from "./popover";

export function DatePicker({
  id,
  value,
  onChange,
  disabledDays,
  popupLabel,
}: {
  readonly id: string;
  readonly value: Date | undefined;
  readonly onChange: (day: Date) => void;
  readonly disabledDays?: ComponentProps<typeof Calendar>["disabled"];
  readonly popupLabel: string;
}) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const [open, setOpen] = useState(false);
  const text = value
    ? value.toLocaleDateString(locale, {
        calendar: "gregory",
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : gt`Select date`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        // The label names the button in place of its text, so the date is its description.
        aria-description={text}
        render={<Button id={id} variant="outline" className="w-full justify-between" />}
      >
        {text}
        <CalendarIcon className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverPopup align="start" aria-label={popupLabel}>
        <Calendar
          mode="single"
          required
          selected={value}
          {...(value === undefined ? {} : { defaultMonth: value })}
          {...(weekStartsOn === undefined ? {} : { weekStartsOn })}
          {...(disabledDays === undefined ? {} : { disabled: disabledDays })}
          onSelect={(day) => {
            onChange(day);
            setOpen(false);
          }}
        />
      </PopoverPopup>
    </Popover>
  );
}
