"use client";
import * as React from "react";
import * as T from "@radix-ui/react-tooltip";

export function Tip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <T.Provider delayDuration={250}>
      <T.Root>
        <T.Trigger asChild>{children}</T.Trigger>
        <T.Portal>
          <T.Content sideOffset={6} className="z-50 rounded-md bg-ink px-2 py-1 text-xs font-medium text-paper">{label}</T.Content>
        </T.Portal>
      </T.Root>
    </T.Provider>
  );
}
