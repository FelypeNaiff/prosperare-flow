import assert from "node:assert/strict";
import test from "node:test";
import { ContoraClient, ContoraError, contoraTokenEnvironment } from "./contora-client";

function env() {
  process.env.CONTORA_ENABLED = "true"; process.env.CONTORA_ENVIRONMENT = "homologacao";
  process.env.CONTORA_OPERATION_MODE = "homologation"; process.env.FISCAL_LOCAL_SIMULATION = "false";
  process.env.CONTORA_PRODUCTION_ENABLED = "false"; process.env.FIREBASE_USE_EMULATORS = "true";
  process.env.FIREBASE_PROJECT_ID = "demo-prosperare-flow-tests";
  process.env.CONTORA_BASE_URL = "https://fiscal.contora.com.br/api/v1"; process.env.CONTORA_API_TOKEN_HOMOLOGACAO = "token-secreto";
}

test("envia Bearer e idempotência apenas no servidor", async () => {
  env(); const previous = global.fetch; let headers: Headers | undefined;
  global.fetch = async (_url, init) => { headers = new Headers(init?.headers); return new Response(JSON.stringify({ ok: true, data: { id: "doc" } }), { status: 201, headers: { "Content-Type": "application/json" } }); };
  try {
    await new ContoraClient().createNfse("company", { payload: {} }, "flow-key-12345678");
    assert.equal(headers?.get("authorization"), "Bearer token-secreto"); assert.equal(headers?.get("idempotency-key"), "flow-key-12345678");
  } finally { global.fetch = previous; }
});

test("sanitiza erro de token inválido e não repete POST", async () => {
  env(); const previous = global.fetch; let calls = 0;
  global.fetch = async () => { calls++; return new Response(JSON.stringify({ message: "Token inválido" }), { status: 401, headers: { "Content-Type": "application/json" } }); };
  try { await assert.rejects(() => new ContoraClient().createNfse("company", {}, "key-123456789012"), (error: any) => error instanceof ContoraError && error.status === 401 && !error.message.includes("token-secreto")); assert.equal(calls, 1); }
  finally { global.fetch = previous; }
});

test("repete GET limitado em rate limit", async () => {
  env(); const previous = global.fetch; let calls = 0;
  global.fetch = async () => { calls++; return calls < 3 ? new Response(JSON.stringify({ message: "limite" }), { status: 429, headers: { "Content-Type": "application/json" } }) : new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } }); };
  try { assert.deepEqual(await new ContoraClient().testConnection(), { ok: true }); assert.equal(calls, 3); }
  finally { global.fetch = previous; }
});

test("consulta convênio no escopo exato da empresa e do município", async () => {
  env(); const previous = global.fetch; let requested = "";
  global.fetch = async (url) => { requested = String(url); return new Response(JSON.stringify({ ok: true, data: { verified: false } }), { status: 200, headers: { "Content-Type": "application/json" } }); };
  try {
    await new ContoraClient().getNfseMunicipalAgreement("empresa-a", "1600303");
    assert.match(requested, /\/companies\/empresa-a\/nfse\/adn-convenio\/1600303$/);
    assert.doesNotMatch(requested, /producao/);
  } finally { global.fetch = previous; }
});

test("usa os endpoints documentados de utilidades somente com GET", async () => {
  env(); const previous = global.fetch; const requests: Array<{ url: string; method: string }> = [];
  global.fetch = async (url, init) => { requests.push({ url: String(url), method: String(init?.method || "GET") }); return new Response(JSON.stringify({ ok: true, data: {} }), { status: 200, headers: { "Content-Type": "application/json" } }); };
  try {
    const client = new ContoraClient(); await client.lookupCnpj("61020600000100"); await client.lookupCep("68900000"); await client.lookupNfseCoverage("1600303");
    assert.deepEqual(requests.map((item) => item.url), ["https://fiscal.contora.com.br/api/v1/utils/cnpj/61020600000100", "https://fiscal.contora.com.br/api/v1/utils/cep/68900000", "https://fiscal.contora.com.br/api/v1/utils/nfse-coverage/1600303"]);
    assert.deepEqual(requests.map((item) => item.method), ["GET", "GET", "GET"]);
  } finally { global.fetch = previous; }
});

test("falha externa GET não expõe token Contora", async () => {
  env(); const previous = global.fetch;
  global.fetch = async () => new Response(JSON.stringify({ message: "serviço indisponível" }), { status: 503, headers: { "Content-Type": "application/json" } });
  try {
    await assert.rejects(() => new ContoraClient().lookupCnpj("61020600000100"), (error: any) => error instanceof ContoraError && error.status === 503 && !error.message.includes("token-secreto"));
  } finally { global.fetch = previous; }
});

test("envia service.competence na posição contratada sem campos alternativos", async () => {
  env(); const previous = global.fetch; let body: any;
  global.fetch = async (_url, init) => { body = JSON.parse(String(init?.body)); return new Response(JSON.stringify({ ok: true, data: { id: "doc" } }), { status: 201, headers: { "Content-Type": "application/json" } }); };
  try {
    await new ContoraClient().createNfse("empresa-a", { environment: "homologacao", payload: { service: { description: "Serviço", competence: "2026-12-01" } } }, "flow-key-competence-1");
    assert.equal(body.payload.service.competence, "2026-12-01");
    assert.equal(body.payload.competence, undefined);
    assert.equal(body.payload.service.competence_date, undefined);
    assert.equal(body.payload.service.additional_info, undefined);
  } finally { global.fetch = previous; }
});

test("lê o ambiente confirmado em token.environment do GET /me", () => {
  assert.equal(contoraTokenEnvironment({ ok: true, token: { environment: "homologacao" } }), "homologacao");
  assert.equal(contoraTokenEnvironment({ data: { environment: "producao" } }), "producao");
});
