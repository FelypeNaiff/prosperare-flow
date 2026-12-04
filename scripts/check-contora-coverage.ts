import "dotenv/config";

const allowedCodes = new Set(["1600303", "1600600"]);
const codes = process.argv.slice(2);
if (!codes.length || codes.some((code) => !allowedCodes.has(code))) throw new Error("Somente Macapá (1600303) e Santana (1600600) estão autorizadas nesta sprint.");
if (process.env.CONTORA_ENVIRONMENT !== "homologacao" || process.env.CONTORA_PRODUCTION_ENABLED === "true") throw new Error("Consulta recusada fora da homologação ou com produção habilitada.");
const token = process.env.CONTORA_API_TOKEN_HOMOLOGACAO;
const baseUrl = process.env.CONTORA_BASE_URL || "https://fiscal.contora.com.br/api/v1";
if (!token) throw new Error("CONTORA_API_TOKEN_HOMOLOGACAO não configurado.");

async function main() {
  for (const code of codes) {
    const response = await fetch(`${baseUrl}/utils/nfse-coverage/${code}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
    const data = await response.json().catch(() => ({}));
    console.log(JSON.stringify({ cityCode: code, httpStatus: response.status, response: data }, null, 2));
    if (!response.ok) process.exitCode = 1;
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
