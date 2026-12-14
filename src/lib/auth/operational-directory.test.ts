import assert from "node:assert/strict";
import test from "node:test";
import { toOperationalDirectoryEntry } from "./operational-directory";

test("diretório omite credenciais e metadados administrativos", () => {
  const result = toOperationalDirectoryEntry("employee-a", {
    fullName: "FUNCIONÁRIO",
    status: "ATIVO",
    profile: "ASSISTENTE",
    loginEmail: "private@gmail.com",
    authUid: "auth-private",
    accessStatus: "ATIVO",
    pin: "secret",
  });
  assert.deepEqual(result, {
    id: "employee-a",
    fullName: "FUNCIONÁRIO",
    name: "",
    status: "ATIVO",
    profile: "ASSISTENTE",
    role: "",
  });
  assert.equal("loginEmail" in result, false);
  assert.equal("authUid" in result, false);
});
