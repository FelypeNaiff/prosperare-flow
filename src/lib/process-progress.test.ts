import assert from "node:assert/strict"
import test from "node:test"
import { calculateConsolidatedProgress, calculateProcessProgress } from "./process-progress"

test("calcula checklist vazio, parcial e completo sem percentual fictício", () => {
  assert.deepEqual(calculateProcessProgress(undefined), { completed: 0, total: 0, hasChecklist: false, ratio: null, percentage: null })
  assert.deepEqual(calculateProcessProgress([]), { completed: 0, total: 0, hasChecklist: false, ratio: null, percentage: null })
  assert.equal(calculateProcessProgress([{ situacao: "a_fazer" }, { situacao: "concluido" }]).percentage, 50)
  assert.equal(calculateProcessProgress([{ situacao: "concluido" }, { situacao: "concluido" }]).percentage, 100)
})

test("mantém precisão interna e arredonda apenas a apresentação", () => {
  const progress = calculateProcessProgress([
    { situacao: "concluido" },
    { situacao: "concluido" },
    { situacao: "a_fazer" },
  ])
  assert.equal(progress.ratio, 2 / 3)
  assert.equal(progress.percentage, 67)
})

test("exclui etapas explicitamente não aplicáveis", () => {
  const progress = calculateProcessProgress([
    { situacao: "concluido" },
    { situacao: "a_fazer", aplicavel: false },
    { situacao: "nao_aplicavel" },
  ])
  assert.deepEqual(progress, { completed: 1, total: 1, hasChecklist: true, ratio: 1, percentage: 100 })
})

test("consolida pela soma dos itens e ignora processos sem checklist", () => {
  const progress = calculateConsolidatedProgress([
    { tarefas: [{ situacao: "concluido" }] },
    { tarefas: [{ situacao: "concluido" }, { situacao: "a_fazer" }, { situacao: "a_fazer" }] },
    { tarefas: [] },
  ])
  assert.deepEqual(progress, { completed: 2, total: 4, hasChecklist: true, ratio: 0.5, percentage: 50 })
})

test("status administrativo do processo não interfere no checklist", () => {
  const process = { situacao: "concluido", tarefas: [{ situacao: "a_fazer" }] }
  assert.equal(calculateProcessProgress(process.tarefas).percentage, 0)
})
