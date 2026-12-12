import assert from "node:assert/strict";
import test from "node:test";
import { canAssignProcessTo, canEditProcess, isCollectiveProcess } from "./process-permissions";

const assistant = { id: "staff-a", profile: "ASSISTENTE", status: "ATIVO" };
const admin = { id: "admin", profile: "ADMINISTRADOR", status: "ATIVO" };

test("funcionário edita processo próprio ou coletivo, mas não processo alheio", () => {
  assert.equal(canEditProcess({ responsavelId: "staff-a" }, assistant), true);
  assert.equal(canEditProcess({ responsavelId: "staff-b" }, assistant), false);
  assert.equal(canEditProcess({ responsavelId: "Geral" }, assistant), true);
  assert.equal(canEditProcess({}, assistant), true);
});

test("funcionário só atribui a si ou mantém processo coletivo", () => {
  assert.equal(canAssignProcessTo("staff-a", assistant), true);
  assert.equal(canAssignProcessTo("staff-b", assistant), false);
  assert.equal(canAssignProcessTo("Geral", assistant), true);
  assert.equal(canAssignProcessTo("staff-b", admin), true);
});

test("inativo não edita e valores vazios são coletivos", () => {
  assert.equal(canEditProcess({ responsavelId: "Geral" }, { ...assistant, status: "INATIVO" }), false);
  assert.equal(isCollectiveProcess({ responsavelId: "" }), true);
  assert.equal(isCollectiveProcess({ responsavelId: "Nenhum" }), true);
});

test("FELYPE e THALYSSON vinculados como administradores mantêm controle completo", () => {
  const felype = { id: "ZmkUQH6UULeieOeQqrmpJARK76B2", profile: "ADMINISTRADOR", status: "ATIVO" };
  const thalysson = { id: "IQd0FcRXSWUZdftKUl9ElQDrYwK2", profile: "ADMINISTRADOR", status: "ATIVO" };
  assert.equal(canEditProcess({ responsavelId: "staff-b" }, felype), true);
  assert.equal(canEditProcess({ responsavelId: "staff-b" }, thalysson), true);
  assert.equal(canAssignProcessTo("staff-b", felype), true);
  assert.equal(canAssignProcessTo("staff-b", thalysson), true);
});
