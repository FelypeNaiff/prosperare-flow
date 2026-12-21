# Central de Agentes e Automações — Fase 01

## Estado desta fase

- **Implementado:** central administrativa, catálogo inicial, cadastros inativos, histórico, aprovações, auditoria, bloqueio client-side nas Rules e API administrativa.
- **Simulado:** análise determinística de vencimentos de certidões, executável somente em projeto Firebase `demo-*` com Emulators.
- **Preparado:** contratos de provedores, adaptadores dos módulos, Google Drive, CALIMA.app e agente local Windows.
- **Indisponível:** execução externa, IA paga, certificados reais, transmissão fiscal, pagamentos e emissão de documentos fiscais.

## Entidades

| Coleção | Finalidade | Acesso direto |
| --- | --- | --- |
| `automationAgents` | configuração de agentes | bloqueado |
| `automationSkills` | skills próprias e versões futuras | bloqueado |
| `automations` | gatilhos e políticas | bloqueado |
| `automationExecutions` | checkpoints, resultados e falhas | bloqueado |
| `automationApprovals` | decisões humanas específicas | bloqueado |
| `automationAuditLogs` | trilha administrativa | bloqueado |

O Admin SDK é utilizado somente pela rota autenticada. Nenhuma credencial fica nas entidades.

## Motor de execução futuro

O contrato prevê fila assíncrona, idempotência, bloqueio de concorrência, timeout, retentativas limitadas, cancelamento, checkpoints, custos e pausa geral. A Fase 01 não cria recursos pagos. A adoção recomendada é Cloud Tasks para comandos e Cloud Run/Functions para workers, após aprovação de orçamento, IAM e observabilidade.

Estados: `PENDENTE`, `EM_EXECUCAO`, `AGUARDANDO_APROVACAO`, `AGUARDANDO_ACAO_HUMANA`, `CONCLUIDO`, `FALHOU`, `CANCELADO`, `BLOQUEADO`.

## Agente local Windows

O agente futuro deve iniciar conexão autenticada de saída, receber apenas comandos tipados e assinados, validar allowlist de ferramentas e exigir aprovação para certificados ou efeitos jurídicos. O protocolo não aceitará shell arbitrário, senhas, PINs, bypass de CAPTCHA ou MFA. Cada tarefa terá nonce, expiração, idempotência, checkpoint e auditoria. Nenhum software foi instalado nesta fase.

## Google Drive

O adaptador futuro armazenará apenas configuração por empresa, pasta autorizada, competência, nome normalizado, ID, link autorizado e hash. OAuth e refresh tokens deverão permanecer em Secret Manager. Não haverá pasta pública nem compartilhamento automático.

## CALIMA.app

Na verificação inicial, a página oficial do Calima descreve o módulo Integra Contador como integração oficial com a API do SERPRO, dentro do Calima Pro, e informa que a habilitação depende do módulo e de procurações eletrônicas por empresa. Isso não constitui uma API pública do CALIMA.app para o FLOW. A ordem de implementação permanece: API oficial/documentada, importação/exportação de arquivos estruturados e, apenas se aprovada, automação assistida local sem contornar controles do produto. Fonte: https://www.calima.com.br/integracontador

## Kit Autopilot

As 12 categorias aparecem como metadados `NAO_CONFIGURADA`. Arquivos adquiridos não são executados ou incorporados automaticamente. A importação futura exige validação de licença, antivírus, inventário, revisão humana, separação de instruções e credenciais e testes isolados.

## Segurança

- Autenticação Firebase verificada no servidor.
- Perfil operacional ativo `ADMINISTRADOR` ou `SÓCIO` obrigatório.
- Coleções inacessíveis diretamente pelas Firestore Rules.
- Aprovações de uso único e transacionais.
- Automação externa criada sempre desativada.
- Respostas com `Cache-Control: private, no-store`.
- Sem tokens, certificados ou dados sigilosos nos logs.
- Entradas estruturadas com Zod e resultados determinísticos tipados.

## Custos

Não há novo serviço pago habilitado nesta fase. Permanecem apenas leituras e escritas administrativas no Firestore e execução normal do App Hosting. Cloud Tasks, workers dedicados, provedores de IA, Drive e integrações externas exigirão autorização de custo separada.
