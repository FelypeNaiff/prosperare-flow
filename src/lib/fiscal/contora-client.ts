import { assertContoraEnabled } from "./config";

export function contoraTokenEnvironment(response: any) {
  const data = response?.data ?? response;
  return String(data?.token?.environment ?? data?.environment ?? "").toLowerCase();
}

export class ContoraError extends Error {
  constructor(message: string, public status: number, public code?: string, public retryable = false) { super(message); }
}

export class ContoraClient {
  private async fetchResponse(path: string, init: RequestInit & { idempotencyKey?: string } = {}) {
    const config = assertContoraEnabled();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${config.token}`);
    headers.set("Accept", init.headers && new Headers(init.headers).get("Accept") || "application/json");
    if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
    if (init.idempotencyKey) headers.set("Idempotency-Key", init.idempotencyKey);
    try {
      return await fetch(`${config.baseUrl}${path}`, { ...init, headers, signal: controller.signal, cache: "no-store" });
    } finally { clearTimeout(timeout); }
  }

  async request<T>(path: string, init: RequestInit & { idempotencyKey?: string } = {}): Promise<T> {
    const config = assertContoraEnabled();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    const method = init.method || "GET";
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    headers.set("Authorization", `Bearer ${config.token}`);
    if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
    if (init.idempotencyKey) headers.set("Idempotency-Key", init.idempotencyKey);
    try {
      const maxAttempts = method === "GET" ? 3 : 1;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const response = await fetch(`${config.baseUrl}${path}`, { ...init, method, headers, signal: controller.signal, cache: "no-store" });
          if (response.ok) {
            if (response.status === 204) return undefined as T;
            return await response.json() as T;
          }
          const data = await response.json().catch(() => ({})) as any;
          const message = String(data?.message || data?.error?.message || `Erro Contora (${response.status})`).slice(0, 500);
          const retryable = response.status === 429 || response.status >= 500;
          if (retryable && attempt < maxAttempts) {
            await new Promise((resolve) => setTimeout(resolve, Math.min(250 * 2 ** attempt, 1000)));
            continue;
          }
          throw new ContoraError(message, response.status, data?.code || data?.error?.code, retryable);
        } catch (error) {
          if (error instanceof ContoraError) throw error;
          if (attempt === maxAttempts) throw error;
        }
      }
      throw new Error("Falha inesperada na requisição Contora.");
    } catch (error) {
      if (error instanceof ContoraError) throw error;
      const timeoutError = error instanceof Error && error.name === "AbortError";
      throw new ContoraError(timeoutError ? "Tempo limite ao consultar o provedor fiscal." : "Provedor fiscal indisponível.", 503, undefined, true);
    } finally { clearTimeout(timeout); }
  }

  testConnection() { return this.request<any>("/me"); }
  lookupCnpj(cnpj: string) { return this.request<any>(`/utils/cnpj/${encodeURIComponent(cnpj)}`); }
  lookupCep(cep: string) { return this.request<any>(`/utils/cep/${encodeURIComponent(cep)}`); }
  lookupNfseCoverage(cityCode: string) { return this.request<any>(`/utils/nfse-coverage/${encodeURIComponent(cityCode)}`); }
  upsertCompany(cnpj: string, payload: unknown) { return this.request<any>(`/companies/by-document/${cnpj}`, { method: "PUT", body: JSON.stringify(payload) }); }
  getCompany(company: string) { return this.request<any>(`/companies/${company}`); }
  getNfseMunicipalAgreement(company: string, cityCode: string) { return this.request<any>(`/companies/${company}/nfse/adn-convenio/${cityCode}`); }
  createNfse(company: string, body: unknown, key: string) { return this.request<any>(`/companies/${company}/nfse/drafts`, { method: "POST", body: JSON.stringify(body), idempotencyKey: key }); }
  nfseStatus(company: string, document: string) { return this.request<any>(`/companies/${company}/nfse/drafts/${document}/status`); }
  dispatchNfse(company: string, document: string, key: string) { return this.request<any>(`/companies/${company}/nfse/drafts/${document}/dispatch`, { method: "POST", body: JSON.stringify({ action: "submit" }), idempotencyKey: key }); }
  refreshNfse(company: string, document: string) { return this.request<any>(`/companies/${company}/nfse/drafts/${document}/refresh`, { method: "POST" }); }
  cancelNfse(company: string, document: string, reason: string, key: string, cancellationCode?: number) { return this.request<any>(`/companies/${company}/nfse/drafts/${document}/cancel`, { method: "POST", body: JSON.stringify({ reason, cancellation_code: cancellationCode }), idempotencyKey: key }); }
  listArtifacts(company: string, document: string) { return this.request<any>(`/companies/${company}/nfse/drafts/${document}/artifacts`); }
  async uploadCertificate(company: string, certificate: Blob, filename: string, password: string) {
    const form = new FormData(); form.set("certificate", certificate, filename); form.set("password", password);
    const response = await this.fetchResponse(`/companies/${company}/certificate`, { method: "POST", body: form });
    if (!response.ok) throw new ContoraError("Não foi possível enviar o certificado à Contora.", response.status);
    return response.json();
  }
  async artifact(company: string, document: string, artifact: string) {
    const response = await this.fetchResponse(`/companies/${company}/nfse/drafts/${document}/artifacts/${artifact}`, { headers: { Accept: "application/xml, application/pdf" } });
    if (!response.ok) throw new ContoraError("Artefato fiscal indisponível.", response.status);
    return response;
  }
}

export const contoraClient = new ContoraClient();
