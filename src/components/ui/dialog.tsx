import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    data-sheet-overlay=""
    className={cn(
      "fixed inset-0 z-50 bg-black/50 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    /** Hide the default close button (useful when modal has its own header with close) */
    hideClose?: boolean;
    /** Hide the grab handle and disable drag-to-close (para modais em tela cheia / detalhes) */
    hideGrab?: boolean;
  }
>(({ className, children, hideClose, hideGrab, ...props }, ref) => {
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const closeRef = React.useRef<HTMLButtonElement | null>(null);
  const drag = React.useRef({ active: false, startY: 0, dy: 0, h: 1 });

  const setRefs = React.useCallback((node: HTMLDivElement | null) => {
    contentRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) (ref as React.MutableRefObject<HTMLDivElement | null>).current = node;
  }, [ref]);

  const getOverlay = () => document.querySelector<HTMLElement>('[data-sheet-overlay][data-state="open"]');

  // Arrastar a alça para baixo para fechar (bottom sheet, só no mobile)
  const onHandleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 640px)").matches) return;
    const content = contentRef.current;
    if (!content) return;
    const d = drag.current;
    d.active = true; d.startY = e.clientY; d.dy = 0; d.h = content.offsetHeight || 1;
    content.style.transition = "none";
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* noop */ }

    const onMove = (ev: PointerEvent) => {
      if (!d.active) return;
      d.dy = Math.max(0, ev.clientY - d.startY);
      content.style.transform = `translateY(${d.dy}px)`;
      const ov = getOverlay(); if (ov) ov.style.opacity = String(Math.max(0.15, 1 - d.dy / d.h));
    };
    const onUp = () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      if (!d.active) return; d.active = false;
      const ov = getOverlay();
      if (d.dy > Math.min(140, d.h * 0.25)) {
        content.style.transition = "transform .22s ease-in";
        content.style.transform = "translateY(100%)";
        if (ov) { ov.style.transition = "opacity .22s"; ov.style.opacity = "0"; }
        window.setTimeout(() => { content.style.animation = "none"; closeRef.current?.click(); }, 200);
      } else {
        content.style.transition = "transform .25s cubic-bezier(.2,.9,.3,1)";
        content.style.transform = "translateY(0)";
        if (ov) { ov.style.transition = "opacity .22s"; ov.style.opacity = ""; }
      }
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
  };

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={setRefs}
        className={cn(
          // Base
          "fixed z-50 grid gap-5 overflow-x-hidden overflow-y-auto border bg-background shadow-2xl outline-none duration-300",
          "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
          // Mobile: bottom sheet (sobe de baixo, cantos arredondados no topo)
          "inset-x-0 bottom-0 w-full max-h-[92dvh] rounded-t-[28px] p-6 pt-6",
          "data-[state=open]:slide-in-from-bottom-full data-[state=closed]:slide-out-to-bottom-full",
          // Desktop: card centralizado
          "sm:inset-x-auto sm:bottom-auto sm:left-[50%] sm:top-[50%] sm:max-w-lg sm:max-h-[90dvh] sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-2xl sm:p-7",
          "sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:zoom-in-95 sm:data-[state=closed]:slide-out-to-left-1/2 sm:data-[state=closed]:slide-out-to-top-[48%] sm:data-[state=open]:slide-in-from-left-1/2 sm:data-[state=open]:slide-in-from-top-[48%]",
          className,
        )}
        {...props}
      >
        {/* Zona de arraste (alça) — só no mobile. Área ampla e central. */}
        {!hideGrab && (
          <div onPointerDown={onHandleDown} className="absolute left-1/2 top-0 z-[55] flex h-12 w-1/2 -translate-x-1/2 touch-none items-start justify-center pt-2.5 sm:hidden" aria-hidden>
            <div className="h-1.5 w-12 rounded-full bg-muted-foreground/30" />
          </div>
        )}
        {children}
        {/* Fechar oculto (usado pelo gesto de arrastar) */}
        <DialogPrimitive.Close ref={closeRef} tabIndex={-1} aria-hidden className="sr-only" />
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-1.5 text-center sm:text-left", className)} {...props} />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&>button]:w-full [&>button]:h-11 sm:[&>button]:w-auto sm:[&>button]:h-10", className)} {...props} />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("text-lg font-semibold leading-none tracking-tight", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
