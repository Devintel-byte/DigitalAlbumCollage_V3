"use client";
import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({
  className,
  children,
  title,
  description,
  ...props
}: React.ComponentPropsWithoutRef<typeof D.Content> & { title: string; description?: string }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-ink/50 backdrop-blur-[2px]" />
      <D.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-panel border border-line bg-surface p-6 shadow-2xl focus:outline-none",
          className,
        )}
        {...props}
      >
        <D.Title className="display-soft text-xl">{title}</D.Title>
        <D.Description className={description ? "mt-1 text-sm text-mute" : "sr-only"}>{description ?? title}</D.Description>
        <div className="mt-4">{children}</div>
        <D.Close aria-label="Close" className="absolute right-3 top-3 rounded-control p-2 text-mute hover:bg-paper-2 hover:text-ink">
          <X className="size-4" />
        </D.Close>
      </D.Content>
    </D.Portal>
  );
}
