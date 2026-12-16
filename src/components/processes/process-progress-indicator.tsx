import { cn } from "@/lib/utils"
import type { ProcessProgress } from "@/lib/process-progress"

export function ProcessProgressIndicator({ progress, compact = false }: { progress: ProcessProgress; compact?: boolean }) {
  if (progress.percentage === null) {
    const label = progress.hasChecklist ? "Sem itens aplicáveis" : "Sem checklist"
    return (
      <div className="min-w-[92px] text-xs text-slate-400" title={label}>
        <span aria-hidden="true">—</span> {label}
      </div>
    )
  }

  const color = progress.percentage === 100
    ? "bg-emerald-500"
    : progress.percentage === 0
      ? "bg-slate-300"
      : "bg-blue-600"

  return (
    <div
      className={cn("min-w-[112px] space-y-1", compact && "min-w-[96px]")}
      title={`${progress.completed} de ${progress.total} itens concluídos`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
        <span className={cn(progress.percentage === 100 ? "text-emerald-600" : "text-slate-600")}>{progress.percentage}%</span>
        <span className="text-slate-400">{progress.completed}/{progress.total}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percentage}>
        <div className={cn("h-full rounded-full transition-[width] duration-300", color)} style={{ width: `${progress.percentage}%` }} />
      </div>
    </div>
  )
}
