import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

/**
 * Bottom sheet on mobile, centred dialog from 640px up. Radix handles the focus
 * trap, Escape to close and returning focus to the trigger.
 */
export const Sheet = Dialog.Root;
export const SheetTrigger = Dialog.Trigger;
export const SheetClose = Dialog.Close;

export function SheetContent({
  title,
  description,
  children,
  className,
  side = 'auto',
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  side?: 'auto' | 'right';
}) {
  // Sheets are often opened from a plain button (not a Radix Trigger), so remember
  // what had focus when the sheet opened and return focus there on close.
  const returnTo = React.useRef<HTMLElement | null>(null);
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-[#17212b]/40 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <Dialog.Content
        onOpenAutoFocus={() => {
          returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(e) => {
          if (returnTo.current?.isConnected) {
            e.preventDefault();
            returnTo.current.focus();
          }
        }}
        className={cn(
          'fixed z-50 flex max-h-[92dvh] flex-col bg-background shadow-raised focus:outline-none',
          side === 'auto' &&
            'inset-x-0 bottom-0 rounded-t-[20px] pb-[calc(16px+var(--safe-bottom))] data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom ' +
              'sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[min(480px,calc(100vw-32px))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[20px] sm:pb-4 sm:data-[state=open]:slide-in-from-bottom-2',
          side === 'right' && 'inset-y-0 right-0 w-[min(460px,100vw)] max-h-none data-[state=open]:animate-in data-[state=open]:slide-in-from-right',
          className,
        )}
      >
        <div className="flex items-start gap-3 px-5 pb-2 pt-5">
          <div className="min-w-0 flex-1">
            <Dialog.Title className="text-[19px] font-semibold leading-snug tracking-[-0.01em]">{title}</Dialog.Title>
            {description ? (
              <Dialog.Description className="mt-1 text-body text-muted-foreground">{description}</Dialog.Description>
            ) : (
              <Dialog.Description className="sr-only">{title}</Dialog.Description>
            )}
          </div>
          <Dialog.Close
            className="-mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-surface"
            aria-label="Close"
          >
            <X size={20} />
          </Dialog.Close>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-1 pt-2">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
