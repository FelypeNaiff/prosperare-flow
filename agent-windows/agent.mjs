#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { homedir, platform, release } from "node:os"
import { spawnSync } from "node:child_process"

const VERSION = "0.1.0"
const ROOT = join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "ProsperareAgent")
const CONFIG_PATH = join(ROOT, "config.json")
const TOKEN_PATH = join(ROOT, "agent-token.dpapi")
const FLOW_URL = (process.env.PROSPERARE_FLOW_URL || "https://prosperareserv.com.br").replace(/\/$/, "")

function ensureRoot() { mkdirSync(ROOT, { recursive: true }) }
function readConfig() { if (!existsSync(CONFIG_PATH)) throw new Error(`Agente não configurado. Execute pair primeiro: ${CONFIG_PATH}`); return JSON.parse(readFileSync(CONFIG_PATH, "utf8")) }
function runPowerShell(script, env = {}) {
  if (platform() !== "win32") throw new Error("O Prosperare Agent Windows requer Windows 10 ou 11.")
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { encoding: "utf8", env: { ...process.env, ...env }, windowsHide: true })
  if (result.status !== 0) throw new Error((result.stderr || "Falha no armazenamento seguro do Windows.").trim())
  return result.stdout.trim()
}
function saveToken(token) {
  ensureRoot()
  runPowerShell("$secure = ConvertTo-SecureString $env:PFW_TOKEN -AsPlainText -Force; $secure | ConvertFrom-SecureString | Set-Content -LiteralPath $env:PFW_TOKEN_PATH", { PFW_TOKEN: token, PFW_TOKEN_PATH: TOKEN_PATH })
}
function loadToken() {
  if (!existsSync(TOKEN_PATH)) throw new Error("Token do dispositivo não encontrado; faça o pareamento novamente.")
  return runPowerShell("$secure = Get-Content -LiteralPath $env:PFW_TOKEN_PATH | ConvertTo-SecureString; $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure); try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }", { PFW_TOKEN_PATH: TOKEN_PATH })
}
async function request(path, options = {}) {
  const response = await fetch(`${FLOW_URL}${path}`, { ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } })
  const body = await response.json().catch(() => ({}))
  if (!response.ok || !body.ok) throw new Error(body.error || `FLOW respondeu HTTP ${response.status}`)
  return body
}
function browserAvailable() {
  if (platform() !== "win32") return false
  return ["msedge.exe", "chrome.exe"].some((name) => spawnSync("where.exe", [name], { windowsHide: true }).status === 0)
}
function profile() {
  const config = readConfig()
  return { deviceName: config.deviceName, deviceId: config.deviceId, agentVersion: VERSION, operatingSystem: `Windows ${release()}`, capabilities: { browser: browserAvailable(), certificates: false, ecac: false, fgtsDigital: false, calima: false, sped: false, googleDrive: false } }
}
async function pair(code) {
  const config = { flowUrl: FLOW_URL, deviceName: process.env.PROSPERARE_DEVICE_NAME || `${process.env.COMPUTERNAME || "Windows"}`, deviceId: process.env.PROSPERARE_DEVICE_ID || (process.env.COMPUTERNAME || "windows-agent").toLowerCase().replace(/[^a-z0-9._-]/g, "-") }
  const body = await request("/api/agent-windows", { method: "POST", body: JSON.stringify({ action: "pair", code, profile: { ...config, agentVersion: VERSION, operatingSystem: `Windows ${release()}`, capabilities: { browser: browserAvailable(), certificates: false, ecac: false, fgtsDigital: false, calima: false, sped: false, googleDrive: false } } }) })
  ensureRoot(); writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), { mode: 0o600 }); saveToken(body.deviceToken)
  console.log(`Pareamento recebido para ${body.deviceId}. Status: ${body.status}. Aguarde aprovação administrativa.`)
}
async function runOnce() {
  const config = readConfig(); const token = loadToken(); const headers = { "x-prosperare-agent-token": token }
  await request("/api/agent-windows", { method: "POST", headers, body: JSON.stringify({ action: "heartbeat" }) })
  const poll = await request("/api/agent-windows", { method: "POST", headers, body: JSON.stringify({ action: "poll" }) })
  if (!poll.task) return console.log("HEARTBEAT_OK SEM_TAREFA")
  const task = poll.task
  if (task.operation !== "DIAGNOSTIC_DEVICE") {
    await request("/api/agent-windows", { method: "POST", headers, body: JSON.stringify({ action: "fail", taskId: task.id, error: "Operação fora do executor explícito deste agente." }) })
    return
  }
  const result = { operation: "DIAGNOSTIC_DEVICE", flowReachable: true, agentVersion: VERSION, browserAvailable: browserAvailable(), canReceiveTasks: true, checkedAt: new Date().toISOString(), externalPortalsAccessed: false, certificatesAccessed: false, personalFilesCollected: false, deviceId: config.deviceId }
  await request("/api/agent-windows", { method: "POST", headers, body: JSON.stringify({ action: "result", taskId: task.id, result }) })
  console.log(`DIAGNOSTIC_DEVICE_CONCLUIDO ${task.id}`)
}
async function loop() { for (;;) { try { await runOnce() } catch (error) { console.error(error instanceof Error ? error.message : error) } await new Promise((resolve) => setTimeout(resolve, 60_000)) } }

const [command, value] = process.argv.slice(2)
if (command === "pair" && value) await pair(value)
else if (command === "once") await runOnce()
else if (command === "run") await loop()
else { console.log("Uso: node agent.mjs pair <CODIGO> | once | run") ; process.exitCode = 2 }
