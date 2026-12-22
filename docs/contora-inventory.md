# Inventário Fiscal Contora — Sprint 01

Fonte: OpenAPI v1 e documentação oficial consultadas em 30/11/2026. Base confirmada: `https://fiscal.contora.com.br/api/v1`; autenticação Bearer. Produção permanece desabilitada no FLOW.

| Funcionalidade | Endpoints principais | Disponibilidade / requisito | Sprint 01 |
|---|---|---|---|
| Identidade e saúde | `GET /me`, `/api/health`, `/api/health/live`, `/api/health/ready` | Chave por ambiente (`/me` protegido) | Cliente e teste de conexão |
| Empresas | `/companies`, `/companies/{id}`, `/companies/by-document/{cnpj}` | Cadastro fiscal no mesmo ambiente da chave | Upsert por CNPJ e vínculo persistido |
| Certificado A1 | `POST /companies/{id}/certificate` | PFX/P12 e senha; matriz pode atender filial conforme regra Contora | Upload sem persistir senha/PFX e snapshot de situação |
| NFS-e | `/companies/{id}/nfse/drafts` e subrotas `dispatch`, `status`, `refresh`, `cancel`, `artifacts` | Cadastro fiscal/certificado; cobertura municipal | Completo para homologação |
| Substituição NFS-e | Mesmo `POST /nfse/drafts`, bloco `payload.substitution` | Somente padrão nacional; chave antiga de 50 dígitos | Contrato e validação implementados; UI avançada futura |
| Cobertura NFS-e | `GET /utils/nfse-coverage/{city_code}`, `/utils/nfse-cities`, `/companies/{id}/nfse/adn-convenio/{city_code}` | Código IBGE | Futuro: assistente municipal |
| NF-e/NFC-e | `/nfe/drafts`, `build`, `dispatch`, `status`, `cancel`, `corrections`, eventos e artefatos | Produção regular | Infraestrutura compartilhada pronta; telas futuras |
| CT-e | `/cte/drafts` e ciclo completo | Produção assistida/controlada | Futuro |
| MDF-e | `/mdfe/drafts`, `build`, `dispatch`, `close`, `cancel` | Produção assistida/controlada | Futuro |
| Documentos recebidos/DF-e | `/companies/{id}/nfe/received`, `sync`, `xml`, `manifest` | Certificado e empresa | Futuro |
| Eventos fiscais | Subrotas `events` e `fiscal-events` por documento | Documento existente | Futuro |
| Webhooks | `/webhooks` e deliveries/test/rotate-secret | HMAC SHA-256 `timestamp.body` | Receptor FLOW implementado; cadastro remoto não realizado |
| Templates | `/templates`, `/{id}`, `/{id}/apply` | Chave válida | Futuro |
| Utilitários | `/utils/cep/{cep}`, `/utils/cnpj/{cnpj}` | Chave válida | Futuro |
| Dashboard | `/dashboard` e `companies`, `documents`, `errors`, `webhooks` | Chave válida | Futuro |
| Responsável técnico/CSRT | `/technical-responsible` e `/csrt/{uf}` | Dados do responsável e UF | Futuro |
| Logos | `/companies/{id}/logo` | Empresa vinculada | Futuro |
| Limites/cotas | Headers de rate limit e `X-Fiscal-Wallet-Balance` | Plano/chave | Tratamento de 429; painel futuro |
| Chaves de API | Console Contora | Token exibido uma vez, separado por ambiente | Configuração manual; nunca exposto no frontend |

## Limitações confirmadas

- HTTP 202 significa somente enfileiramento, nunca autorização.
- Cancelamento é assíncrono e pode não ser suportado por um município; Salvador exige cancelamento no portal municipal e posterior `refresh`.
- Substituição existe apenas no padrão nacional por meio do bloco `substitution`, não por endpoint próprio.
- A documentação/OpenAPI não estabelece regra específica de Macapá nem emissão por procuração eletrônica. Esses pontos exigem confirmação com a Contora antes da empresa piloto; nenhuma regra foi inventada.
- Códigos nacional e municipal não são intercambiáveis e são preservados como strings, inclusive zeros à esquerda.
