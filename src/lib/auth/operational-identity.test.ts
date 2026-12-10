import assert from "node:assert/strict";
import test from "node:test";
import {
  OperationalIdentityError,
  resolveOperationalIdentity,
  sanitizeOperationalIdentity,
} from "./operational-identity";

test("resolve administrador individual por authUid preservando ID operacional", () => {
  const identity = resolveOperationalIdentity("auth-admin", [{
    id: "operational-admin",
    data: { authUid: "auth-admin", status: "ATIVO", profile: "ADMINISTRADOR" },
  }]);
  assert.equal(identity.id, "operational-admin");
  assert.equal(identity.authUid, "auth-admin");
});

test("resolve funcionário individual e mantém homônimos separados por UID", () => {
  const candidates = [
    { id: "employee-a", data: { authUid: "auth-a", status: "ATIVO", fullName: "MESMO NOME" } },
    { id: "employee-b", data: { authUid: "auth-b", status: "ATIVO", fullName: "MESMO NOME" } },
  ];
  assert.equal(resolveOperationalIdentity("auth-a", candidates).id, "employee-a");
  assert.equal(resolveOperationalIdentity("auth-b", candidates).id, "employee-b");
});

test("usuário inativo e conta sem vínculo são bloqueados", () => {
  assert.throws(
    () => resolveOperationalIdentity("auth-inactive", [{ id: "inactive", data: { authUid: "auth-inactive", status: "INATIVO" } }]),
    (error) => error instanceof OperationalIdentityError && error.code === "INACTIVE",
  );
  assert.throws(
    () => resolveOperationalIdentity("auth-missing", []),
    (error) => error instanceof OperationalIdentityError && error.code === "NOT_LINKED",
  );
});

test("vínculo duplicado é bloqueado sem escolher por nome ou e-mail", () => {
  assert.throws(
    () => resolveOperationalIdentity("auth-conflict", [
      { id: "first", data: { authUid: "auth-conflict", status: "ATIVO", email: "igual@example.test" } },
      { id: "second", data: { authUid: "auth-conflict", status: "ATIVO", email: "igual@example.test" } },
    ]),
    (error) => error instanceof OperationalIdentityError && error.code === "CONFLICT",
  );
});

test("documento legado users/authUid preserva contingência sem PIN", () => {
  const identity = resolveOperationalIdentity("legacy-admin", [{
    id: "legacy-admin",
    data: { status: "ATIVO", profile: "ADMINISTRADOR", pin: "1234", internalSecret: "hidden" },
  }]);
  const safe = sanitizeOperationalIdentity(identity);
  assert.equal(safe.id, "legacy-admin");
  assert.equal("pin" in safe, false);
  assert.equal("internalSecret" in safe, false);
});

test("navegador não pode selecionar identidade de outro funcionário", () => {
  assert.throws(
    () => resolveOperationalIdentity("auth-a", [{ id: "employee-b", data: { authUid: "auth-b", status: "ATIVO" } }]),
    (error) => error instanceof OperationalIdentityError && error.code === "NOT_LINKED",
  );
});

test("perfil CLIENTE é preservado para o Portal", () => {
  const identity = resolveOperationalIdentity("auth-client", [{
    id: "client-user",
    data: { authUid: "auth-client", status: "ATIVO", profile: "CLIENTE", allowedCnpjs: ["00000000000100"] },
  }]);
  assert.equal(identity.profile, "CLIENTE");
  assert.deepEqual(identity.allowedCnpjs, ["00000000000100"]);
});
