# Preparação do FLOW oficial com Contora em homologação

## Situação identificada

- Repositório: `FelypeNaiff/prosperare-flow`; branch de trabalho `feature/contora-fiscal-integration`; branch padrão do remoto `main`.
- Projeto Firebase oficial usado pelo cliente web existente: `studio-4435305402-8a684`.
- O `apphosting.yaml` existia, mas configurava somente `GEMINI_API_KEY`. Agora declara o modo oficial, o bloqueio produtivo e referências a segredos Contora.
- `.firebaserc` permanece apontando para `demo-prosperare-flow` intencionalmente. Ele serve apenas ao fluxo local e não deve ser usado como origem implícita para uma publicação oficial.
- O identificador do backend App Hosting e a branch viva são metadados do Console e não estão versionados. Devem ser confirmados antes da publicação. `origin/HEAD -> origin/main` é evidência da branch padrão do Git, não confirmação da branch vinculada ao backend.

## Arquitetura preparada

`FISCAL_DATA_MODE` separa a fonte dos dados do modo operacional Contora:

| Uso | Dados | Contora | Proteções |
| --- | --- | --- | --- |
| Desenvolvimento | Emulator `demo-*` | simulação | nenhum acesso oficial |
| FLOW oficial | Firebase oficial | homologação | administradores, empresa autorizada, produção bloqueada |
| Produção fiscal | Firebase oficial | produção | continua recusada pelo código |

No FLOW oficial, usuários autenticam pelo Firebase Auth existente e continuam usando seus documentos em `users`. Clientes são lidos da coleção `clients`; nenhum usuário ou cliente é recriado. Dados fiscais complementares são gravados apenas em `fiscalCompanyConfigs/{cnpj}__homologation`, vinculados por `clientId` e CNPJ. Consultas cadastrais externas nunca atualizam automaticamente o documento principal do cliente.

O Firebase Admin usa credenciais padrão do App Hosting e ignora regras Firestore. Por isso as rotas fiscais verificam token, perfil ativo, função administrativa, existência do cliente, CNPJ/vínculo, autorização expressa e pertencimento do documento antes de cada acesso privilegiado. As coleções fiscais permanecem negadas ao SDK cliente nas regras Firestore.

## Variáveis e segredos

Valores não sensíveis estão preparados em `apphosting.yaml`. Segredos obrigatórios:

- `CONTORA_API_TOKEN_HOMOLOGACAO`
- `CONTORA_WEBHOOK_SECRET`
- `GEMINI_API_KEY` (já referenciado pelo projeto)

Não configurar `CONTORA_API_TOKEN_PRODUCAO`. Nunca usar prefixo `NEXT_PUBLIC_` em tokens ou segredos.

## Publicação segura — somente após autorização

1. No Console Firebase, abrir App Hosting > backend > Settings > Deployment e registrar: backend ID, região, repositório, diretório raiz, branch viva e estado do rollout automático. Desativar rollout automático durante a janela controlada.
2. Registrar o rollout atualmente ativo e seu commit. Fazer export/backup gerenciado do Firestore oficial antes de qualquer mudança de regras ou uso do módulo.
3. Revisar as alterações acumuladas da branch contra `origin/main`; resolver conflitos sem descartar mudanças do sistema existente.
4. Criar/rotacionar os segredos no projeto oficial com `firebase apphosting:secrets:set CONTORA_API_TOKEN_HOMOLOGACAO --project studio-4435305402-8a684` e `firebase apphosting:secrets:set CONTORA_WEBHOOK_SECRET --project studio-4435305402-8a684`. Conceder acesso ao backend quando solicitado.
5. Confirmar no Console que nenhuma variável homônima está sobrescrevendo os bloqueios de `apphosting.yaml`, pois valores do Console têm precedência.
6. Validar as regras em emulador e, após aprovação específica, publicar somente regras com `firebase deploy --only firestore:rules --project studio-4435305402-8a684`. Não executar seed, importação ou exclusão.
7. Integrar o commit aprovado à branch viva confirmada. Criar rollout manual pelo Console ou `firebase apphosting:rollouts:create BACKEND_ID --git-commit COMMIT_ID`.
8. Validar com um administrador real: login/PIN, módulos existentes, seleção da empresa piloto autorizada, banner de homologação, isolamento entre empresas e `GET /me`. Não vincular empresa, enviar certificado ou emitir nota durante o smoke test inicial.
9. Habilitar somente a configuração fiscal da empresa piloto. Cada ação remota permanece sujeita a confirmação explícita.

## Rollback

1. Interromper novas operações fiscais e desativar `CONTORA_ENABLED` no Console, se necessário.
2. App Hosting > Rollouts: executar rollback instantâneo para o rollout registrado antes da publicação. Isso restaura imagem e ambiente daquele rollout.
3. Se for necessário manter segredos/configuração atuais, criar um rollout reconstruído a partir do commit anterior.
4. Se regras Firestore tiverem sido publicadas, republicar o arquivo de regras anterior previamente arquivado.
5. Não apagar `fiscalCompanyConfigs`, `fiscalDocuments` ou eventos. Registros são aditivos e segregados por ambiente; qualquer reconciliação deve ser manual e auditável.

## Pendências impeditivas para publicar

- Confirmar no Console o backend ID, região e branch viva do App Hosting.
- Confirmar que os segredos existem no Secret Manager e que o backend possui acesso.
- Autorizar explicitamente commit, integração de branch, atualização de regras e rollout.
- Selecionar a empresa piloto real e preencher sua configuração fiscal complementar por um administrador autorizado.
- Executar backup oficial e smoke test pós-rollout. Nenhuma dessas ações foi realizada nesta preparação.
