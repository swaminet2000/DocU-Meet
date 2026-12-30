import { useEffect, useRef } from 'react';
import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  trailingIcon?: React.ReactNode;
}

/** Material Design 3 Outlined Text Field with floating notch label */
export function M3TextField({ label, trailingIcon, className = '', id, ...props }: TextFieldProps) {
  const inputId = id || `m3-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div className={`relative ${className}`}>
      <input
        id={inputId}
        placeholder=" "
        {...props}
        className="peer w-full rounded-lg border border-[#cac4d0] bg-white px-3 pt-2.5 pb-1.5 text-xs text-[#1c1b1f] transition-all focus:border-2 focus:border-[#2b1d84] focus:px-[11px] focus:pt-[9px] focus:pb-[5px] focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
      />
      <label
        htmlFor={inputId}
        className="pointer-events-none absolute left-2.5 top-0 -translate-y-1/2 bg-white px-1 text-[10px] font-medium text-[#49454f] transition-all peer-placeholder-shown:top-1/2 peer-placeholder-shown:text-xs peer-placeholder-shown:font-normal peer-placeholder-shown:text-[#79747e] peer-focus:top-0 peer-focus:text-[10px] peer-focus:font-semibold peer-focus:text-[#2b1d84]"
      >
        {label}
      </label>
      {trailingIcon && (
        <div className="absolute right-3 top-1/2 -translate-y-1/2">{trailingIcon}</div>
      )}
    </div>
  );
}

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
}

/** Material Design 3 Outlined Textarea with floating notch label */
export function M3TextArea({ label, className = '', id, ...props }: TextAreaProps) {
  const inputId = id || `m3-ta-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 6}px`;
  }, [props.value]);

  return (
    <div className={`relative ${className}`}>
      <textarea
        ref={taRef}
        id={inputId}
        placeholder=" "
        {...props}
        className="peer w-full resize-none overflow-hidden rounded-lg border border-[#cac4d0] bg-white px-3 pt-2.5 pb-1.5 text-xs text-[#1c1b1f] transition-all focus:border-2 focus:border-[#2b1d84] focus:px-[11px] focus:pt-[9px] focus:pb-[5px] focus:outline-none disabled:bg-slate-100"
      />
      <label
        htmlFor={inputId}
        className="pointer-events-none absolute left-2.5 top-0 -translate-y-1/2 bg-white px-1 text-[10px] font-medium text-[#49454f] transition-all peer-placeholder-shown:top-3.5 peer-placeholder-shown:text-xs peer-placeholder-shown:font-normal peer-placeholder-shown:text-[#79747e] peer-focus:top-0 peer-focus:text-[10px] peer-focus:font-semibold peer-focus:text-[#2b1d84]"
      >
        {label}
      </label>
    </div>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
}

/** Material Design 3 Outlined Select */
export function M3Select({ label, children, className = '', id, ...props }: SelectProps) {
  const selectId = id || `m3-sel-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div className={`relative ${className}`}>
      <select
        id={selectId}
        {...props}
        className="w-full appearance-none rounded-lg border border-[#cac4d0] bg-white px-3 py-2 pr-7 text-xs text-[#1c1b1f] transition-all focus:border-2 focus:border-[#2b1d84] focus:px-[11px] focus:py-[7px] focus:outline-none disabled:bg-slate-100"
      >
        {children}
      </select>
      <label
        htmlFor={selectId}
        className="pointer-events-none absolute left-2.5 top-0 -translate-y-1/2 bg-white px-1 text-[10px] font-semibold text-[#49454f]"
      >
        {label}
      </label>
      <svg
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#49454f]"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </div>
  );
}

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
  description?: string;
}

/** Material Design 3 Switch */
export function M3Switch({ checked, onChange, disabled, label, description }: SwitchProps) {
  return (
    <label className={`flex items-center justify-between gap-4 rounded-2xl border border-[#e7e0ec] bg-[#f7f9ff] p-3.5 ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
      <div>
        <div className="text-sm font-semibold text-[#1c1b1f]">{label}</div>
        {description && <div className="text-xs text-[#49454f] mt-0.5">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-colors ${
          checked
            ? 'border-[#2b1d84] bg-[#2b1d84]'
            : 'border-[#79747e] bg-[#e7e0ec]'
        }`}
      >
        <span
          className={`inline-block rounded-full transition-all ${
            checked
              ? 'h-5 w-5 translate-x-5.5 bg-white'
              : 'h-4 w-4 translate-x-1 bg-[#79747e]'
          }`}
        />
      </button>
    </label>
  );
}
