# Contora — prontidão controlada para produção (Sprint 06)

Data da verificação técnica: 03/12/2026.

## Estado entregue

O FLOW suporta três modos isolados: `simulation`, `homologation` e `production`. A configuração versionada do App Hosting continua em homologação, com `CONTORA_PRODUCTION_ENABLED=false` e `CONTORA_PRODUCTION_EMERGENCY_STOP=true`. Portanto, este trabalho não ativa produção.

Já existiam: autenticação Firebase server-side, seleção de cliente real, perfis administrativos, configuração fiscal por CNPJ, vínculo Contora, certificado consultado sem expor PFX/senha, rascunho NFS-e, dispatch, status, refresh, cancelamento, artefatos, idempotência, reconciliação e webhook assinado/deduplicado.

Foram acrescentados: modo produtivo fail-closed, token produtivo exclusivo, empresa piloto única, confirmação nominal de operações produtivas, segregação de configurações e documentos por modo, validação do ambiente do token via `/me`, validação de ambiente em webhook e bloqueio emergencial.

## Contratos oficiais confirmados

- Base URL v1: `https://fiscal.contora.com.br/api/v1`.
- Autenticação: `Authorization: Bearer <token>`; homologação e produção usam chaves distintas.
- A empresa deve existir no mesmo ambiente da chave. O rascunho informa `environment` como `homologacao` ou `producao`.
- NFS-e usa rascunho, dispatch assíncrono, consulta/refresh, cancelamento e artefatos. Escritas usam `Idempotency-Key`.
- Webhook v1 usa HMAC SHA-256 sobre `timestamp.body`; eventos documentais informam `data.environment`.
- Certificado A1 é administrado na Contora. O FLOW apenas consulta metadados e nunca recebe senha ou arquivo PFX.

Referências: documentação geral, NFS-e, empresas, autenticação, certificados, resiliência/idempotência, webhooks e OpenAPI oficiais da Contora.

## Secrets produtivos

Criar no Secret Manager, sem colocar valores em arquivo ou chat:

- `CONTORA_API_TOKEN_PRODUCAO` — chave Contora de produção, exclusiva.
- `CONTORA_WEBHOOK_SECRET` — já existente; confirmar que coincide com o endpoint produtivo ou criar/rotacionar conforme a política operacional.
- `CONTORA_WEBHOOK_SECRET_PRODUCAO` — assinatura exclusiva do endpoint produtivo; não reutilizar o segredo de homologação.

Não reutilizar `CONTORA_API_TOKEN_HOMOLOGACAO`.

## Publicação oficial (ainda não autorizada)

1. Confirmar conclusão e restauração testável do backup Firestore.
2. Criar a chave produtiva na Contora e o secret `CONTORA_API_TOKEN_PRODUCAO`.
3. Conceder ao backend `prosperare-flow-oficial` acesso somente às versões necessárias dos secrets.
4. Manter o primeiro rollout em homologação e validar `/me`, autenticação, empresa e certificado.
5. Após autorização expressa, alterar em uma única revisão: `CONTORA_OPERATION_MODE=production`, `CONTORA_ENVIRONMENT=producao`, `CONTORA_PRODUCTION_ENABLED=true`, `CONTORA_PRODUCTION_PILOT_CNPJ=<CNPJ autorizado>`, `CONTORA_PRODUCTION_EMERGENCY_STOP=false` e referenciar o secret produtivo.
6. Revisar diff, build e variáveis efetivas antes do rollout manual. Não habilitar rollout automático.

## Ativação da empresa piloto (ainda não autorizada)

1. Usar conta com perfil `ADMINISTRADOR`, `SÓCIO` ou `CONTADOR/GESTOR`.
2. Confirmar que o CNPJ selecionado é exatamente `CONTORA_PRODUCTION_PILOT_CNPJ`.
3. Conferir regime, inscrição municipal, CNAE, município/IBGE e endereço.
4. Salvar a configuração fiscal no modo produtivo; ela fica em documento separado do ambiente de homologação.
5. Vincular a empresa com confirmação explícita e confirmar no `/me` que a chave é `producao`.
6. Cadastrar o A1 diretamente no console Contora e atualizar somente o status pelo FLOW.
7. Confirmar convênio/adaptação municipal e os códigos de serviço com o contador.

## Primeira emissão real (ainda não autorizada)

1. Criar um único rascunho com chave de idempotência única e revisar emitente, tomador, competência, serviço, retenções e valores.
2. Não transmitir enquanto o bloqueio emergencial estiver ativo.
3. No dispatch, revisar o resumo e digitar exatamente `CONFIRMO EMISSÃO FISCAL EM PRODUÇÃO`.
4. Após `202/queued`, não recriar nem redespachar. Acompanhar webhook/status até estado terminal.
5. Em timeout, tratar como resultado desconhecido e reconciliar por status antes de qualquer nova ação.
6. Baixar e arquivar XML/PDF após autorização.

## Rollback e emergência

O primeiro comando operacional é definir `CONTORA_PRODUCTION_EMERGENCY_STOP=true`. Em seguida, manter `CONTORA_PRODUCTION_ENABLED=false` e voltar `CONTORA_OPERATION_MODE=homologation`/`CONTORA_ENVIRONMENT=homologacao` em novo rollout manual. Desativar o webhook no console Contora se houver incidente de entrega. Não apagar documentos nem reutilizar chaves de idempotência; reconciliar operações `unknown` antes de retomar.

## Pendências reais antes de emitir

- autorização expressa de publicação e ativação produtiva;
- backup Firestore concluído e verificável;
- secret produtivo criado e permissão do backend confirmada;
- chave/conta/empresa produtiva configuradas na Contora;
- empresa piloto definida e dados fiscais revisados;
- A1 real cadastrado na Contora e titularidade confirmada;
- webhook testado e então ativado;
- validação contábil dos códigos e da primeira NFS-e.
