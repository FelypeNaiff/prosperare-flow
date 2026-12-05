# Sprint 07 — prontidão para publicação FLOW + Contora

Revisão realizada em 04/12/2026. Nenhum commit, push, merge, deploy, alteração remota ou operação fiscal foi executado.

## Identificação

- Git root: `C:/Projetos/PROSPERARE FLOW 2503 NOVO`
- Branch: `feature/contora-fiscal-integration`
- HEAD: `3641a36e28fffe6178b0e2bd04a8a656292b910a`
- Base comum com `main`: `1be1ac3adbc9e881a4a3df6a27563b0d65c9084f`
- Index: vazio.
- A branch contém dois commits anteriores não específicos da Contora: `e97c69d` e `3641a36`.

Antes do PR, atualizar a branch com `main` e resolver explicitamente o menu Fiscal. `main` contém o PROSPERARE FISCAL próprio em `/fiscal/nfse`; a integração Contora foi isolada em `/fiscal/contora/nfse` para não substituí-lo.

## Configuração da primeira publicação

```text
CONTORA_OPERATION_MODE=homologation
CONTORA_ENVIRONMENT=homologacao
CONTORA_PRODUCTION_ENABLED=false
CONTORA_PRODUCTION_EMERGENCY_STOP=true
```

`CONTORA_API_TOKEN_PRODUCAO` e `CONTORA_WEBHOOK_SECRET_PRODUCAO` não são referenciados no `apphosting.yaml` inicial. Sua ausência não impede build ou inicialização em homologação.

## Matriz de variáveis

| Nome | Valor não sensível esperado | Tipo | Disponibilidade | Obrigatória | Finalidade | Rollback seguro |
|---|---|---|---|---|---|---|
| `FISCAL_DATA_MODE` | `official` | padrão | runtime | sim | usar Firebase oficial | `official` |
| `FIREBASE_PROJECT_ID` | `studio-4435305402-8a684` | padrão | build/runtime | sim | projeto Admin SDK | manter |
| `FIREBASE_USE_EMULATORS` | `false` | padrão | runtime | sim | impedir emuladores oficiais | `false` |
| `NEXT_PUBLIC_FIREBASE_USE_EMULATORS` | `false` | padrão pública | build/runtime | sim | Firebase Client oficial | `false` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `studio-4435305402-8a684` | padrão pública | build/runtime | sim | Firebase Client | manter |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | ID público do app | padrão pública | build/runtime | sim | Firebase Client | manter versão anterior |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | chave pública Firebase | padrão pública | build/runtime | sim | Firebase Client | manter versão anterior |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `studio-4435305402-8a684.firebaseapp.com` | padrão pública | build/runtime | sim | autenticação | manter |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | ID público configurado | padrão pública | build/runtime | sim | Firebase Client | manter |
| `CONTORA_OPERATION_MODE` | inicial `homologation`; futuro `production` | padrão | runtime | sim | modo fiscal | `homologation` |
| `CONTORA_ENVIRONMENT` | inicial `homologacao`; futuro `producao` | padrão | runtime | sim | ambiente do contrato | `homologacao` |
| `CONTORA_ENABLED` | `true` | padrão | runtime | sim | habilitar integração | `false` para bloqueio total |
| `CONTORA_PRODUCTION_ENABLED` | inicial `false` | padrão | runtime | sim | chave mestra produtiva | `false` |
| `CONTORA_PRODUCTION_EMERGENCY_STOP` | inicial `true` | padrão | runtime | sim | parada emergencial | `true` |
| `CONTORA_PRODUCTION_PILOT_CNPJ` | 14 dígitos, somente na ativação | padrão | runtime | só produção | limitar piloto | remover e bloquear produção |
| `CONTORA_NFSE_COMPETENCE_CONFIRMED` | `true` após validação | padrão | runtime | para dispatch | liberar competência revisada | `false` |
| `FISCAL_LOCAL_SIMULATION` | `false` | padrão | runtime | sim | impedir simulação no oficial | `false` |
| `CONTORA_API_TOKEN_HOMOLOGACAO` | não registrar valor | Secret | runtime | homologação | autenticação Contora | revogar/rotacionar |
| `CONTORA_WEBHOOK_SECRET` | não registrar valor | Secret | runtime | webhook homologação | HMAC de homologação | desativar endpoint |
| `CONTORA_API_TOKEN_PRODUCAO` | não registrar valor | Secret | runtime | só produção | autenticação produtiva | revogar e bloquear produção |
| `CONTORA_WEBHOOK_SECRET_PRODUCAO` | não registrar valor | Secret | runtime | só produção | HMAC produtivo segregado | desativar endpoint |
| `GEMINI_API_KEY` | não registrar valor | Secret | conforme módulo atual | existente | recurso preexistente do FLOW | manter versão anterior |

Variáveis definidas no console prevalecem sobre `apphosting.yaml`; conferir as efetivamente usadas em cada rollout.

## Banco, regras e índices

- Não há migração destrutiva ou atualização em massa.
- Configurações usam IDs distintos por modo: `__homologation` e `__production`; documentos carregam `operationMode` e `environment`.
- Documentos legados sem `operationMode` continuam classificados como simulação.
- As consultas fiscais atuais usam filtros simples; não foi identificado índice composto adicional.
- As coleções fiscais são bloqueadas ao Firebase Client e acessadas somente pelo Admin SDK. Publicar regras é uma ação separada e requer autorização expressa.

## Procedimento de publicação

1. Atualizar referências remotas e integrar `main` na branch sem apagar alterações locais.
2. Preservar `/fiscal/nfse` e `/fiscal/configuracoes` do PROSPERARE FISCAL; manter Contora em `/fiscal/contora/nfse`.
3. Revisar os dois commits preexistentes não fiscais e decidir se entram no PR ou se serão separados.
4. Confirmar que o PR contém apenas os arquivos aprovados, sem `.env`, tokens, PFX ou logs.
5. Executar testes fiscais, TypeScript, build e `git diff --check` no estado integrado com `main`.
6. Criar commit, push e PR somente após autorização do proprietário.
7. Revisar o PR, aprovar e fazer merge em `main`.
8. No App Hosting `prosperare-flow-oficial`, conferir variáveis efetivas e criar rollout manual apontando para o commit aprovado de `main`.
9. Acompanhar Cloud Build/Cloud Run; validar login, dashboard, módulo Contora, `/me`, empresa, certificado e webhook inativo/teste.
10. Manter produção bloqueada e não publicar regras Firestore junto ao rollout sem autorização específica.

## Transição produtiva

1. Criar chave de produção no console Contora e validá-la exclusivamente com `GET /api/v1/me`.
2. Criar `CONTORA_API_TOKEN_PRODUCAO` e `CONTORA_WEBHOOK_SECRET_PRODUCAO` no Secret Manager.
3. Conceder `roles/secretmanager.secretAccessor` somente ao service agent/backend necessário, preferencialmente via `firebase apphosting:secrets:grantaccess`.
4. Anexar os secrets ao backend com disponibilidade de runtime e salvar sem rollout enquanto não houver autorização.
5. Configurar `CONTORA_PRODUCTION_PILOT_CNPJ`.
6. Criar/vincular a empresa no ambiente da chave produtiva e cadastrar o A1 diretamente na Contora.
7. Validar cobertura/convênio municipal e parâmetros com o contador.
8. Cadastrar um endpoint webhook produtivo para a mesma URL pública, usando o secret produtivo separado; testar HMAC, empresa e `data.environment=producao` antes de ativar.
9. Com autorização expressa, alterar modo/ambiente, habilitar produção e retirar a parada emergencial em um rollout manual controlado.
10. Realizar uma única emissão legítima, com confirmação nominal, e acompanhar até estado terminal.

O mesmo URL HTTP pode ser usado em homologação e produção, mas o cadastro Contora é vinculado à empresa. A configuração produtiva deve ser validada separadamente e usar segredo produtivo próprio.

## Rollback

1. Definir `CONTORA_PRODUCTION_EMERGENCY_STOP=true` e `CONTORA_PRODUCTION_ENABLED=false`.
2. Desativar o webhook produtivo no console Contora.
3. Usar rollback instantâneo para o rollout anterior no App Hosting quando o problema for de código/configuração daquela imagem.
4. Se for necessário manter secrets/configurações mais recentes, criar novo rollout de um commit anterior.
5. Não apagar documentos; reconciliar estados `unknown`, filas e webhooks antes de retomar.

## Parecer

O código local está apto aos testes de publicação, mas o PR só estará **APTO PARA PUBLICAÇÃO** depois de integrar a `main`, resolver o menu/rotas preservando o PROSPERARE FISCAL e revisar os dois commits não fiscais já presentes na branch. Produção permanece não autorizada.
