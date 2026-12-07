"use client";
import * as React from "react";
import * as S from "@radix-ui/react-slider";

export function SliderRow({ label, value, min, max, step = 1, unit = "", onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  const id = React.useId();
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between">
        <span id={id} className="text-sm font-medium">{label}</span>
        <span className="text-xs tabular-nums text-mute">{value}{unit}</span>
      </div>
      <S.Root aria-labelledby={id} className="relative flex h-5 touch-none select-none items-center" value={[value]} min={min} max={max} step={step} onValueChange={([v]) => onChange(v)}>
        <S.Track className="relative h-1.5 grow rounded-full bg-line"><S.Range className="absolute h-full rounded-full bg-cyano" /></S.Track>
        <S.Thumb className="block size-5 rounded-full border-2 border-cyano bg-white shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyano/40" />
      </S.Root>
    </div>
  );
}
