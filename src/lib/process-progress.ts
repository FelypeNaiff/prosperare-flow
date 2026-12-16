export type ProcessTask = {
  situacao?: string | null
  aplicavel?: boolean | null
}

export type ProcessProgress = {
  completed: number
  total: number
  hasChecklist: boolean
  ratio: number | null
  percentage: number | null
}

const isApplicableTask = (task: ProcessTask) => {
  if (task.aplicavel === false) return false
  const status = String(task.situacao || "").toLowerCase().trim()
  return status !== "nao_aplicavel" && status !== "não_aplicável" && status !== "dispensado"
}

export const calculateProcessProgress = (tasks: ProcessTask[] | null | undefined): ProcessProgress => {
  if (!Array.isArray(tasks) || tasks.length === 0) {
    return { completed: 0, total: 0, hasChecklist: false, ratio: null, percentage: null }
  }

  const applicableTasks = tasks.filter(isApplicableTask)
  if (applicableTasks.length === 0) {
    return { completed: 0, total: 0, hasChecklist: true, ratio: null, percentage: null }
  }

  const completed = applicableTasks.filter((task) => task.situacao === "concluido").length
  const ratio = completed / applicableTasks.length

  return {
    completed,
    total: applicableTasks.length,
    hasChecklist: true,
    ratio,
    percentage: Math.round(ratio * 100),
  }
}

export const calculateConsolidatedProgress = (
  processes: Array<{ tarefas?: ProcessTask[] | null }> | null | undefined,
): ProcessProgress => {
  const totals = (processes || []).reduce(
    (result, process) => {
      const progress = calculateProcessProgress(process.tarefas)
      return {
        completed: result.completed + progress.completed,
        total: result.total + progress.total,
        hasChecklist: result.hasChecklist || progress.hasChecklist,
      }
    },
    { completed: 0, total: 0, hasChecklist: false },
  )

  if (totals.total === 0) return { ...totals, ratio: null, percentage: null }
  const ratio = totals.completed / totals.total
  return { ...totals, ratio, percentage: Math.round(ratio * 100) }
}
