import { AppIcon } from "@/components/ui/AppIcon";
import { formatAR } from "@/lib/date";
import { remoteWorkDays, remoteOfficeDates } from "@/lib/absences/remoteWork";

export default function RemoteRangeSummary({ from, to }: { from: string; to: string }) {
  const days = remoteWorkDays(from, to);
  return <div role="status" aria-live="polite" aria-atomic="true" className="max-w-lg rounded-xl border border-lll-accent-alt/30 bg-lll-accent-alt/10 p-3">
    <div className="flex items-start gap-2">
      <AppIcon name="calendar" className="mt-0.5 h-4 w-4 shrink-0 text-lll-accent-alt" />
      <div>
        <p className="text-sm font-semibold text-lll-text">{days > 0
          ? `Del ${formatAR(from)} al ${formatAR(to)} · ${days} días de corrido`
          : "Elegí el día de inicio para ver tu período"}</p>
        {days > 0 && <p className="mt-1 text-xs text-lll-text-soft">Consume {days} días de Trabajo Remoto y {remoteOfficeDates(from, to).length} días de Home Office.</p>}
      </div>
    </div>
  </div>;
}
