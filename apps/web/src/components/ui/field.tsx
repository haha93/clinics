import type * as React from 'react';
import { cn } from '@/lib/utils';
import { Label } from './label';

/**
 * Label, control, helper text and error in the same layout for every form field.
 * The error replaces the helper and is tied to the control with aria-describedby.
 */
export function Field({
  id,
  label,
  description,
  error,
  className,
  children,
}: {
  id: string;
  label: React.ReactNode;
  description?: React.ReactNode;
  error?: React.ReactNode;
  className?: string;
  children: (aria: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => React.ReactNode;
}) {
  const messageId = `${id}-message`;
  const hasMessage = Boolean(error || description);
  return (
    <div className={cn('grid content-start gap-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': hasMessage ? messageId : undefined })}
      {error ? (
        <p id={messageId} className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : description ? (
        <p id={messageId} className="text-xs text-muted-foreground">
          {description}
        </p>
      ) : null}
    </div>
  );
}
