import assert from "node:assert/strict"
import test from "node:test"
import { analyzeSkillFiles, containsCredentialMarker, fixtureSkillFiles, inspectZip, normalizedArchivePath } from "./skill-import"

function zipStored(name: string, content: string) {
  const data = Buffer.from(content)
  const nameBuffer = Buffer.from(name)
  const local = Buffer.alloc(30 + nameBuffer.length + data.length)
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6); local.writeUInt16LE(0, 8); local.writeUInt32LE(0, 10); local.writeUInt32LE(0, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuffer.length, 26); nameBuffer.copy(local, 30); data.copy(local, 30 + nameBuffer.length)
  const central = Buffer.alloc(46 + nameBuffer.length)
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0, 8); central.writeUInt16LE(0, 10); central.writeUInt32LE(0, 12); central.writeUInt32LE(0, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBuffer.length, 28); nameBuffer.copy(central, 46)
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(central.length, 12); eocd.writeUInt32LE(local.length, 16)
  return Buffer.concat([local, central, eocd])
}

test("inspeciona ZIP textual sem executar conteúdo", () => {
  const files = inspectZip(zipStored("SKILL.md", "name: Certidões\ninputs: CNPJ"))
  assert.equal(files[0].path, "SKILL.md")
  assert.match(files[0].content || "", /CNPJ/)
})

test("bloqueia path traversal e extensões executáveis", () => {
  assert.throws(() => normalizedArchivePath("../evil.sh"))
  assert.throws(() => inspectZip(zipStored("run.ps1", "Write-Host danger")))
})

test("analisa somente campos declarados e mantém skill não operacional", () => {
  const analysis = analyzeSkillFiles(fixtureSkillFiles("---\nname: CND piloto\nversion: 1.0.0\n---\ninputs: CNPJ\noutputs: relatório", "CND piloto"))
  assert.equal(analysis.name, "CND piloto")
  assert.equal(analysis.version, "1.0.0")
  assert.deepEqual(analysis.inputs, ["CNPJ"])
  assert.equal(analysis.requiresAi, null)
})

test("recusa credenciais e chaves privadas", () => {
  assert.equal(containsCredentialMarker("token=abc"), true)
  assert.equal(containsCredentialMarker("-----BEGIN PRIVATE KEY-----"), true)
})
