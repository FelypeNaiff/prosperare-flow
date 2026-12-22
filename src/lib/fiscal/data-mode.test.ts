import assert from "node:assert/strict";
import test from "node:test";
import { resolveFiscalDataMode } from "./data-mode";

test("separa Firebase oficial do emulador", () => {
  assert.equal(resolveFiscalDataMode({ FISCAL_DATA_MODE: "emulator", FIREBASE_USE_EMULATORS: "true", FIREBASE_PROJECT_ID: "demo-flow" }), "emulator");
  assert.equal(resolveFiscalDataMode({ FISCAL_DATA_MODE: "official", FIREBASE_USE_EMULATORS: "false", FIREBASE_PROJECT_ID: "studio-oficial" }), "official");
});

test("impede combinações cruzadas de dados", () => {
  assert.throws(() => resolveFiscalDataMode({ FISCAL_DATA_MODE: "official", FIREBASE_USE_EMULATORS: "true", FIREBASE_PROJECT_ID: "studio-oficial" }), /não pode/);
  assert.throws(() => resolveFiscalDataMode({ FISCAL_DATA_MODE: "emulator", FIREBASE_USE_EMULATORS: "false", FIREBASE_PROJECT_ID: "demo-flow" }), /exige/);
});
