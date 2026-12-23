"use client";

import { useEffect, useRef } from 'react';
import flatpickr from 'flatpickr';
import 'flatpickr/dist/flatpickr.css';
import { twMerge } from 'tailwind-merge';
import Label from './Label';
import { CalenderIcon } from '../../icons';
import Hook = flatpickr.Options.Hook;
import DateOption = flatpickr.Options.DateOption;
import type { Instance } from 'flatpickr/dist/types/instance';

type PropsType = {
  id: string;
  mode?: "single" | "multiple" | "range" | "time";
  onChange?: Hook | Hook[];
  defaultDate?: DateOption | DateOption[];
  label?: string;
  placeholder?: string;
  enableTime?: boolean;
  dateFormat?: string;
  className?: string;
  iconClassName?: string;
  name?: string;
  required?: boolean;
  altInput?: boolean;
  altFormat?: string;
  disabled?: boolean;
  minDate?: string;
  maxDate?: string;
};

export default function DatePicker({
  id,
  mode,
  onChange,
  label,
  defaultDate,
  placeholder,
  enableTime = false,
  dateFormat,
  className,
  iconClassName,
  name,
  required,
  altInput,
  altFormat,
  disabled = false,
  minDate,
  maxDate,
}: PropsType) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pickerRef = useRef<Instance | null>(null);
  const onChangeRef = useRef(onChange);
  const resolvedDateFormat = dateFormat || (enableTime ? "Y-m-d H:i" : "Y-m-d");

  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  useEffect(() => {
    if (!inputRef.current) {
      return;
    }

    const flatPickr = flatpickr(inputRef.current, {
      mode: mode || "single",
      static: false,
      monthSelectorType: "static",
      prevArrow: '<svg class="stroke-current" width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M12.5 15L7.5 10L12.5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      nextArrow: '<svg class="stroke-current" width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M7.5 15L12.5 10L7.5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      dateFormat: resolvedDateFormat,
      onChange: (dates, text, instance) => {
        const callbacks = onChangeRef.current;
        if (Array.isArray(callbacks)) callbacks.forEach(callback => callback(dates, text, instance));
        else callbacks?.(dates, text, instance);
      },
      enableTime,
      minDate,
      maxDate,
      time_24hr: true,
      allowInput: true,
      altInput,
      altFormat,
      disableMobile: true,
    });
    pickerRef.current = flatPickr;

    return () => {
      flatPickr.destroy();
      pickerRef.current = null;
    };
  }, [mode, id, resolvedDateFormat, enableTime, altInput, altFormat, minDate, maxDate]);

  useEffect(() => {
    const picker = pickerRef.current;
    if (!picker) return;
    if (defaultDate == null || defaultDate === "") picker.clear(false);
    else if (typeof defaultDate !== "string" || picker.input.value !== defaultDate) picker.setDate(defaultDate, false);
  }, [defaultDate]);

  return (
    <div>
      {label && <Label htmlFor={id}>{label}</Label>}

      <div className={altInput ? "relative date-picker-with-alt" : "relative"}>
        <input
          id={id}
          name={name}
          ref={inputRef}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          className={twMerge(
            "h-11 w-full rounded-lg border appearance-none px-4 py-2.5 pr-11 text-sm shadow-theme-xs placeholder:text-gray-400 focus:outline-hidden focus:ring-3 bg-transparent text-gray-800 border-gray-300 focus:border-brand-400 focus:ring-brand-400/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-500",
            className
          )}
        />

        <span className="pointer-events-none absolute right-3.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center text-brand-500 leading-none dark:text-brand-400">
          <CalenderIcon
            className={twMerge("block size-[18px] overflow-visible", iconClassName)}
          />
        </span>
      </div>
    </div>
  );
}
