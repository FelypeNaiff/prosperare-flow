import { inflateRawSync } from "node:zlib"
import { createHash } from "node:crypto"

export const SKILL_IMPORT_LIMITS = {
  maxPackageBytes: 5 * 1024 * 1024,
  maxFileBytes: 512 * 1024,
  maxFiles: 100,
  maxExpandedBytes: 10 * 1024 * 1024,
  maxCompressionRatio: 1000,
} as const

export type InspectedSkillFile = {
  path: string
  size: number
  sha256: string
  content: string | null
  binary: boolean
}

export type SkillImportAnalysis = {
  primaryFile: string | null
  name: string | null
  description: string | null
  author: string | null
  version: string | null
  department: string | null
  instructions: string | null
  files: Array<Pick<InspectedSkillFile, "path" | "size" | "sha256" | "binary">>
  dependencies: string[]
  tools: string[]
  portals: string[]
  requiresCertificate: boolean | null
  requiresBrowser: boolean | null
  requiresAi: boolean | null
  inputs: string[]
  outputs: string[]
  risks: string[]
  humanApprovalRequired: boolean | null
  license: string | null
}

function fail(message: string): never {
  throw new Error(message)
}

export function normalizedArchivePath(input: string) {
  const path = input.replaceAll("\\", "/").replace(/^\/+/, "")
  if (!path || path.endsWith("/")) return null
  const parts = path.split("/")
  if (parts.some((part) => !part || part === "." || part === ".." || part.includes("\0"))) fail("Arquivo ZIP contém caminho inseguro.")
  return parts.join("/")
}

export function isUnsupportedImportPath(path: string) {
  return /\.(exe|com|bat|cmd|ps1|psm1|vbs|js|mjs|cjs|dll|so|dylib|msi|scr|jar|sh|bash|php|py|pfx|p12|key|pem)$/i.test(path)
}

function sha256(buffer: Buffer) {
  return createHash("sha256").update(buffer).digest("hex")
}

function decodeText(buffer: Buffer) {
  if (buffer.includes(0)) return null
  return buffer.toString("utf8")
}

function readUInt32(buffer: Buffer, offset: number) {
  if (offset < 0 || offset + 4 > buffer.length) fail("Estrutura ZIP inválida.")
  return buffer.readUInt32LE(offset)
}

export function inspectZip(buffer: Buffer): InspectedSkillFile[] {
  if (buffer.length > SKILL_IMPORT_LIMITS.maxPackageBytes) fail("Pacote acima do limite de 5 MB.")
  const start = Math.max(0, buffer.length - 65_557)
  let eocd = -1
  for (let i = buffer.length - 22; i >= start; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) fail("ZIP sem diretório central válido.")
  const entries = buffer.readUInt16LE(eocd + 10)
  const centralSize = readUInt32(buffer, eocd + 12)
  const centralOffset = readUInt32(buffer, eocd + 16)
  if (!entries || entries > SKILL_IMPORT_LIMITS.maxFiles || centralOffset + centralSize > buffer.length) fail("ZIP excede os limites de arquivos ou possui estrutura inválida.")

  const result: InspectedSkillFile[] = []
  let cursor = centralOffset
  let expanded = 0
  const seen = new Set<string>()
  for (let index = 0; index < entries; index++) {
    if (readUInt32(buffer, cursor) !== 0x02014b50) fail("Entrada ZIP inválida.")
    const flags = buffer.readUInt16LE(cursor + 8)
    const method = buffer.readUInt16LE(cursor + 10)
    const compressedSize = readUInt32(buffer, cursor + 20)
    const uncompressedSize = readUInt32(buffer, cursor + 24)
    const nameLength = buffer.readUInt16LE(cursor + 28)
    const extraLength = buffer.readUInt16LE(cursor + 30)
    const commentLength = buffer.readUInt16LE(cursor + 32)
    const externalAttributes = readUInt32(buffer, cursor + 38)
    const localOffset = readUInt32(buffer, cursor + 42)
    const rawName = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8")
    if (/[\\/]$/.test(rawName)) {
      cursor += 46 + nameLength + extraLength + commentLength
      continue
    }
    const path = normalizedArchivePath(rawName)
    if (!path || seen.has(path)) fail("ZIP contém nome de arquivo duplicado ou diretório inválido.")
    seen.add(path)
    if (isUnsupportedImportPath(path)) fail(`Arquivo não permitido no pacote: ${path}`)
    if ((flags & 1) !== 0 || ![0, 8].includes(method)) fail(`Arquivo ZIP criptografado ou compressão não suportada: ${path}`)
    if (uncompressedSize > SKILL_IMPORT_LIMITS.maxFileBytes || compressedSize > SKILL_IMPORT_LIMITS.maxFileBytes || (compressedSize > 0 && uncompressedSize / compressedSize > SKILL_IMPORT_LIMITS.maxCompressionRatio)) fail(`Arquivo ZIP acima dos limites: ${path}`)
    expanded += uncompressedSize
    if (expanded > SKILL_IMPORT_LIMITS.maxExpandedBytes) fail("Expansão do ZIP acima do limite permitido.")
    if ((externalAttributes >>> 16 & 0xf000) === 0xa000) fail("ZIP contém link simbólico não permitido.")
    if (readUInt32(buffer, localOffset) !== 0x04034b50) fail("Cabeçalho local do ZIP inválido.")
    const localNameLength = buffer.readUInt16LE(localOffset + 26)
    const localExtraLength = buffer.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    const dataEnd = dataStart + compressedSize
    if (dataEnd > buffer.length) fail("Dados ZIP truncados.")
    const compressed = buffer.subarray(dataStart, dataEnd)
    const content = method === 0 ? compressed : inflateRawSync(compressed)
    if (content.length !== uncompressedSize) fail("Tamanho expandido do ZIP não confere.")
    result.push({ path, size: content.length, sha256: sha256(content), content: decodeText(content), binary: decodeText(content) === null })
    cursor += 46 + nameLength + extraLength + commentLength
  }
  return result
}

function frontMatter(text: string) {
  const match = text.match(/^---\s*\n([\s\S]*?)\n---\s*\n/)
  const values: Record<string, string> = {}
  if (!match) return values
  for (const line of match[1].split(/\r?\n/)) {
    const pair = line.match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/)
    if (pair) values[pair[1].toLowerCase()] = pair[2].replace(/^['"]|['"]$/g, "")
  }
  return values
}

function firstList(text: string, labels: string[]) {
  for (const label of labels) {
    const match = text.match(new RegExp(`^\\s*(?:[-*]\\s*)?${label}\\s*:\\s*(.+)$`, "im"))
    if (match) return match[1].split(",").map((value) => value.trim()).filter(Boolean)
  }
  return []
}

function declaredBoolean(text: string, labels: string[]) {
  const value = firstList(text, labels)[0]?.toLowerCase()
  return value === undefined ? null : ["true", "sim", "yes", "necessário", "necessaria", "required"].includes(value)
}

export function containsCredentialMarker(text: string) {
  return /(senha|password|token|api[_-]?key|secret|pin|certificado digital)\s*[:=]/i.test(text) || /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i.test(text)
}

export function analyzeSkillFiles(files: InspectedSkillFile[], manualName?: string, manualDescription?: string): SkillImportAnalysis {
  const textFile = files.find((file) => /^skill\.md$/i.test(file.path.split("/").pop() || "")) || files.find((file) => file.content !== null && /\.(md|markdown|json)$/i.test(file.path))
  const text = textFile?.content || ""
  if (containsCredentialMarker(text)) fail("Instruções contêm marcador de credencial; o conteúdo não foi armazenado.")
  let declared: Record<string, string> = frontMatter(text)
  if (textFile?.path.toLowerCase().endsWith(".json")) {
    try {
      const parsed = JSON.parse(text)
      if (parsed && typeof parsed === "object") declared = Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === "string").map(([key, value]) => [key.toLowerCase(), String(value)]))
    } catch { /* análise fica pendente para revisão humana */ }
  }
  return {
    primaryFile: textFile?.path || null,
    name: manualName || declared.name || declared.title || null,
    description: manualDescription || declared.description || null,
    author: declared.author || declared.origin || null,
    version: declared.version || null,
    department: declared.department || declared.departamento || null,
    instructions: text || null,
    files: files.map(({ path, size, sha256: hash, binary }) => ({ path, size, sha256: hash, binary })),
    dependencies: firstList(text, ["dependencies", "dependencias", "prerequisites", "pré-requisitos"]),
    tools: firstList(text, ["tools", "ferramentas", "required-tools"]),
    portals: firstList(text, ["portals", "portais", "external-portals"]),
    requiresCertificate: declaredBoolean(text, ["requires-certificate", "requiresCertificate", "certificado"]),
    requiresBrowser: declaredBoolean(text, ["requires-browser", "requiresBrowser", "navegador"]),
    requiresAi: declaredBoolean(text, ["requires-ai", "requiresAi", "inteligência artificial"]),
    inputs: firstList(text, ["inputs", "entradas"]),
    outputs: firstList(text, ["outputs", "saídas", "resultados"]),
    risks: firstList(text, ["risks", "riscos", "sensitive-actions"]),
    humanApprovalRequired: declaredBoolean(text, ["human-approval", "humanApprovalRequired", "aprovação humana"]),
    license: declared.license || declared.licença || null,
  }
}

export function fixtureSkillFiles(text: string, name: string): InspectedSkillFile[] {
  const content = Buffer.from(text, "utf8")
  return [{ path: "SKILL.md", size: content.length, sha256: sha256(content), content: text, binary: false }].map((file) => ({ ...file, path: name ? "SKILL.md" : file.path }))
}

export function contentHash(content: string | Buffer) {
  return sha256(Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8"))
}
