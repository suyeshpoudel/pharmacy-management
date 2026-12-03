import { useId } from 'react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { FieldContext } from './fieldContext';

interface FormFieldProps {
  label?: string;
  htmlFor?: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function FormField({ label, htmlFor, error, hint, required, className, children }: FormFieldProps) {
  const generatedId = useId();
  const descriptionId = `${generatedId}-description`;
  const hasDescription = Boolean(error || hint);
  const labelContent = <>{label}{required ? <span aria-hidden="true" className="ml-0.5 text-rose-500">*</span> : null}</>;
  const labelClass = 'block text-xs font-medium text-slate-700';
  const content = (
    <>
      {htmlFor && label ? <label htmlFor={htmlFor} className={labelClass}>{labelContent}</label> : null}
      <FieldContext.Provider value={{ controlId: htmlFor, describedBy: hasDescription ? descriptionId : undefined, invalid: Boolean(error), required }}>
        {children}
      </FieldContext.Provider>
      {hasDescription ? <p id={descriptionId} className={cn('text-xs', error ? 'text-rose-600' : 'text-slate-500')}>{error || hint}</p> : null}
    </>
  );

  if (label && !htmlFor) {
    return <fieldset className={cn('space-y-1.5', className)} aria-describedby={hasDescription ? descriptionId : undefined}><legend className={labelClass}>{labelContent}</legend>{content}</fieldset>;
  }
  return <div className={cn('space-y-1.5', className)}>{content}</div>;
}
