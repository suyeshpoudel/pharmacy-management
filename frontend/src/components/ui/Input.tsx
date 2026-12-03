import { forwardRef, useContext } from 'react';
import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';
import { FieldContext } from './fieldContext';

const baseField =
  'w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm transition-colors placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 aria-invalid:border-rose-500 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500';

function useFieldProps(id?: string, describedBy?: string) {
  const field = useContext(FieldContext);
  const matches = Boolean(field.controlId && field.controlId === id);
  return {
    'aria-describedby': [describedBy, matches && field.describedBy].filter(Boolean).join(' ') || undefined,
    'aria-invalid': matches && field.invalid ? true : undefined,
    'aria-required': matches && field.required ? true : undefined,
  };
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    const fieldProps = useFieldProps(props.id, props['aria-describedby']);
    return <input ref={ref} {...fieldProps} {...props} aria-describedby={fieldProps['aria-describedby']} aria-invalid={props['aria-invalid'] ?? fieldProps['aria-invalid']} aria-required={props['aria-required'] ?? fieldProps['aria-required']} className={cn(baseField, 'h-10', className)} />;
  }
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...props }, ref) {
    const fieldProps = useFieldProps(props.id, props['aria-describedby']);
    return <select ref={ref} {...fieldProps} {...props} aria-describedby={fieldProps['aria-describedby']} aria-invalid={props['aria-invalid'] ?? fieldProps['aria-invalid']} aria-required={props['aria-required'] ?? fieldProps['aria-required']} className={cn(baseField, 'h-10 pr-8', className)}>{children}</select>;
  }
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    const fieldProps = useFieldProps(props.id, props['aria-describedby']);
    return <textarea ref={ref} {...fieldProps} {...props} aria-describedby={fieldProps['aria-describedby']} aria-invalid={props['aria-invalid'] ?? fieldProps['aria-invalid']} aria-required={props['aria-required'] ?? fieldProps['aria-required']} className={cn(baseField, 'min-h-24 py-2', className)} />;
  }
);
