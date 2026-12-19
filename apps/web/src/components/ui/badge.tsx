import { cva, type VariantProps } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const badgeVariants = cva('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap', {
  variants: {
    variant: {
      booked: 'border-transparent bg-accent text-primary',
      cancelled: 'border-transparent bg-muted text-muted-foreground',
      completed: 'border-transparent bg-green-50 text-success',
      rescheduled: 'border-amber-200 bg-amber-50 text-warning-foreground',
      outline: 'text-foreground',
    },
  },
  defaultVariants: { variant: 'outline' },
});

export function Badge({ className, variant, ...props }: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
