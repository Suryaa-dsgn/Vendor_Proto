import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { CircleNotch } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  // Labels may wrap (long words at 320px / 200% zoom); heights are minimums, never fixed.
  'inline-flex max-w-full items-center justify-center gap-2 text-center leading-snug font-semibold transition-[background-color,color,box-shadow,transform] duration-150 ' +
    'disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] select-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground hover:bg-primary-hover shadow-sm',
        secondary: 'border border-[var(--border-strong)] bg-background text-foreground hover:bg-surface',
        soft: 'bg-primary-soft text-primary hover:bg-[#dbefe8]',
        ghost: 'text-foreground hover:bg-surface',
        destructive: 'border border-destructive/30 bg-background text-destructive hover:bg-destructive-soft',
        link: '!justify-start !px-0 !text-left text-primary underline-offset-4 shadow-none hover:underline',
      },
      size: {
        lg: 'min-h-[52px] rounded-btn px-5 py-2 text-[16px]',
        md: 'min-h-12 rounded-btn px-4 py-2 text-[15px]',
        sm: 'min-h-11 rounded-[10px] px-3.5 py-1.5 text-[14px]',
        icon: 'h-11 w-11 rounded-full',
      },
      block: { true: 'w-full' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
  loadingText?: string;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, block, asChild, loading, loadingText, children, disabled, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, block }), className)}
        disabled={asChild ? undefined : disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading && !asChild ? (
          <>
            <CircleNotch className="animate-spin" size={18} aria-hidden />
            <span>{loadingText ?? 'Sending…'}</span>
          </>
        ) : (
          children
        )}
      </Comp>
    );
  },
);
Button.displayName = 'Button';
