import test from "node:test";
import assert from "node:assert/strict";
import { documentMode, isClearlyFictitiousCompany, isCompanyHomologationAuthorized, isSimulatedIdentifier, resolveOperationMode } from "./operation-mode";

const safeBase = { FISCAL_DATA_MODE: "emulator", FIREBASE_USE_EMULATORS: "true", FIREBASE_PROJECT_ID: "demo-prosperare-flow", CONTORA_ENVIRONMENT: "homologacao", CONTORA_PRODUCTION_ENABLED: "false", FISCAL_LOCAL_SIMULATION: "false" };

test("separa explicitamente simulação e homologação real", () => {
  assert.equal(resolveOperationMode({ ...safeBase, CONTORA_OPERATION_MODE: "simulation" }), "simulation");
  assert.equal(resolveOperationMode({ ...safeBase, CONTORA_OPERATION_MODE: "homologation" }), "homologation");
});

test("produção permanece bloqueada por padrão", () => {
  assert.throws(() => resolveOperationMode({ ...safeBase, FISCAL_DATA_MODE: "official", FIREBASE_USE_EMULATORS: "false", FIREBASE_PROJECT_ID: "studio-oficial", CONTORA_OPERATION_MODE: "production", CONTORA_ENVIRONMENT: "producao" }), /bloqueada por padrão/);
});

test("produção exige todas as travas e uma única empresa piloto", () => {
  const production = { ...safeBase, FISCAL_DATA_MODE: "official", FIREBASE_USE_EMULATORS: "false", FIREBASE_PROJECT_ID: "studio-oficial", CONTORA_OPERATION_MODE: "production", CONTORA_ENVIRONMENT: "producao", CONTORA_PRODUCTION_ENABLED: "true", CONTORA_PRODUCTION_EMERGENCY_STOP: "false", CONTORA_PRODUCTION_PILOT_CNPJ: "12345678000195" };
  assert.equal(resolveOperationMode(production), "production");
  assert.throws(() => resolveOperationMode({ ...production, CONTORA_PRODUCTION_EMERGENCY_STOP: "true" }), /emergencial/);
  assert.throws(() => resolveOperationMode({ ...production, CONTORA_PRODUCTION_PILOT_CNPJ: "" }), /piloto/);
  assert.throws(() => resolveOperationMode({ ...production, FISCAL_DATA_MODE: "emulator", FIREBASE_USE_EMULATORS: "true", FIREBASE_PROJECT_ID: "demo-flow" }), /Firebase oficial/);
});

test("homologação aceita Firebase oficial explicitamente separado", () => {
  assert.equal(resolveOperationMode({ ...safeBase, FISCAL_DATA_MODE: "official", CONTORA_OPERATION_MODE: "homologation", FIREBASE_PROJECT_ID: "studio-oficial", FIREBASE_USE_EMULATORS: "false" }), "homologation");
  assert.throws(() => resolveOperationMode({ ...safeBase, FISCAL_DATA_MODE: "official", CONTORA_OPERATION_MODE: "simulation", FIREBASE_PROJECT_ID: "studio-oficial", FIREBASE_USE_EMULATORS: "false" }), /Simulação fiscal/);
});

test("homologação recusa ambiente de produção e simulação simultânea", () => {
  assert.throws(() => resolveOperationMode({ ...safeBase, CONTORA_OPERATION_MODE: "homologation", CONTORA_ENVIRONMENT: "producao" }), /homologacao/);
  assert.throws(() => resolveOperationMode({ ...safeBase, CONTORA_OPERATION_MODE: "homologation", FISCAL_LOCAL_SIMULATION: "true" }), /não pode usar/);
});

test("bloqueia identificadores simulados", () => {
  assert.equal(isSimulatedIdentifier("local-empresa-a"), true);
  assert.equal(isSimulatedIdentifier("sim-000001"), true);
  assert.equal(isSimulatedIdentifier("f13d85ab-35c1-44bb-a847-8a25529150de"), false);
});

test("bloqueia empresas fictícias e permite piloto confirmado", () => {
  assert.equal(isClearlyFictitiousCompany({ razaoSocial: "EMPRESA FICTÍCIA ALFA", localTestOnly: true }), true);
  assert.equal(isClearlyFictitiousCompany({ razaoSocial: "PROSPERARE SERVIÇOS CONTÁBEIS", localTestOnly: false }), false);
});

test("documentos legados permanecem exclusivamente na simulação", () => {
  assert.equal(documentMode({ localSimulation: true }), "simulation");
  assert.equal(documentMode({ operationMode: "homologation" }), "homologation");
  assert.equal(documentMode({ operationMode: "production" }), "production");
});

test("FLOW oficial autoriza somente a configuração fiscal da empresa sem depender de flags no cliente", () => {
  assert.equal(isCompanyHomologationAuthorized("official", { realHomologationAuthorized: true }, { homologationAuthorized: true, responsibleConfirmed: true, productionEnabled: false }), true);
  assert.equal(isCompanyHomologationAuthorized("official", { realHomologationAuthorized: true, responsibleConfirmed: true }, null), false);
  assert.equal(isCompanyHomologationAuthorized("official", {}, { homologationAuthorized: true, responsibleConfirmed: true, productionEnabled: true }), false);
});
