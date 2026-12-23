"use client";

import { AppIcon } from "@/components/ui/AppIcon";

export default function RemoteDurationSelector({ value, onChange, disabled = false }: {
  value: 7 | 15;
  onChange: (days: 7 | 15) => void;
  disabled?: boolean;
}) {
  return <fieldset disabled={disabled} className="max-w-lg space-y-3">
    <legend className="mb-3 text-sm font-semibold text-lll-text">¿Cuántos días querés pedir?</legend>
    <div className="grid grid-cols-2 gap-3">
    {([7, 15] as const).map((days) => {
      const selected = value === days;
      return <button
        key={days}
        type="button"
        aria-pressed={selected}
        disabled={disabled}
        onClick={() => onChange(days)}
        className={`flex min-h-20 items-center justify-between gap-2 rounded-xl border-2 px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lll-accent-alt focus-visible:ring-offset-2 focus-visible:ring-offset-lll-bg disabled:cursor-not-allowed disabled:opacity-50 ${selected
          ? "border-lll-accent-alt bg-lll-accent-alt/15 shadow-[0_0_0_1px_rgba(38,198,218,0.15)]"
          : "border-lll-border bg-lll-bg-softer hover:border-lll-accent-alt/50 hover:bg-lll-bg-soft"}`}
      >
        <span><span className="block text-lg font-bold text-lll-text">{days} días</span><span className="mt-0.5 block text-xs text-lll-text-soft">De corrido</span></span>
        <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${selected ? "border-lll-accent-alt bg-lll-accent-alt text-lll-bg" : "border-lll-text-soft/50"}`}>
          {selected && <AppIcon name="check" className="h-4 w-4" />}
        </span>
      </button>;
    })}
    </div>
    <p className="text-xs leading-5 text-lll-text-soft">Elegí el día de inicio en el calendario. Podés cambiar a {value === 7 ? "15" : "7"} días después: mantenemos el inicio y ajustamos el final automáticamente.</p>
  </fieldset>;
}
