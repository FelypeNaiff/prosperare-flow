# Plano controlado de migração da identidade individual

Este documento prepara uma futura implantação no projeto oficial. Ele não autoriza criação de contas, claims, vínculos, publicação de regras, merge ou rollout.

## Princípios obrigatórios

- `users/{operationalUserId}` continua sendo o cadastro canônico e preserva o ID usado por Processos, Demandas e auditorias.
- `authIdentityLinks/{authUid}.operationalUserId` e `users/{operationalUserId}.authUid` devem ser criados na mesma transação administrativa.
- Nome e Gmail servem para conferência humana, nunca para associação automática.
- Cada Auth UID pode apontar para um único ID operacional e cada ID operacional pode receber no máximo um Auth UID.
- Usuários inativos, vínculos parciais, conflitos, aprovações vencidas e contas desativadas bloqueiam a operação.
- A conta de contingência permanece isolada e não representa funcionários.

## Dependências e ordem de publicação

1. Aprovar nominalmente a matriz Auth UID → ID operacional.
2. Confirmar uma conta administrativa individual e uma contingência funcional antes de qualquer mudança.
3. Fazer backup dos documentos-alvo, índices de unicidade, claims atuais e metadados Auth.
4. Abrir uma janela administrativa de até 15 minutos para o primeiro executor.
5. Ativar e homologar primeiro o administrador principal.
6. Ativar um funcionário piloto não administrativo e validar permissões reais.
7. Ativar os demais funcionários em lotes pequenos, com checkpoint entre usuários.
8. Somente depois de todas as identidades necessárias estarem prontas, considerar merge e rollout do aplicativo compatível.
9. Publicar Firestore Rules em uma janela independente, após confirmar que o aplicativo compatível está disponível e que a matriz de usuários não contém pendências críticas.
10. Retirar a contingência temporária somente após período de estabilidade e autorização separada.

As regras novas não devem ser publicadas antes da preparação das identidades. Sem os ponteiros recíprocos, usuários que hoje dependem da conta compartilhada ou de seleção local falharão fechados e poderão perder acesso aos módulos operacionais.

## Matriz prévia de unicidade

Para cada vínculo proposto, realizar somente leituras e registrar `updateTime`:

- conta Auth existe, está ativa e tem titularidade confirmada;
- `users/{operationalUserId}` existe, está ativo e possui o perfil aprovado;
- `users/{operationalUserId}.authUid` está ausente ou já contém exatamente o Auth UID aprovado;
- não existe outro documento `users` com o mesmo `authUid`;
- `authIdentityLinks/{authUid}` está ausente ou aponta exatamente para o ID operacional aprovado;
- não existe outro `authIdentityLinks` apontando para o mesmo ID operacional;
- Gmail não está configurado em outro cadastro operacional;
- cadastro histórico não foi selecionado como canônico por coincidência de nome.

Qualquer duplicidade ou divergência exige decisão manual antes da operação.

## Backup e checkpoint

Antes de cada usuário, guardar em repositório administrativo protegido:

- metadados Auth necessários, estado `disabled` e claims atuais, sem tokens ou credenciais;
- conteúdo e `updateTime` de `users/{operationalUserId}`;
- conteúdo ou ausência de `authIdentityLinks/{authUid}`;
- referências de Processos e Demandas ao ID operacional, somente contagens e identificadores necessários;
- ausência dos IDs reservados de aprovação, operação e rollback;
- referência imutável da autorização expressa do proprietário.

O checkpoint do lote deve registrar: usuário, IDs aprovados, hashes ou versões do backup, operação, auditoria, resultado da homologação e decisão de continuar.

## Bootstrap administrativo

1. Exigir autorização expressa separada para claims temporárias, grant, aprovação e vínculo.
2. Preservar integralmente as claims anteriores.
3. Adicionar temporariamente `identityLinkAdmin: true` e o ID operacional confirmado.
4. Criar `identityLinkAdminGrants/{executorAuthUid}` com executor, ações mínimas, aprovação verificável e expiração máxima de 15 minutos.
5. Criar uma aprovação nominal e de uso único para a operação exata.
6. Executar `activateIdentityLink` somente em ambiente administrativo confiável habilitado para o projeto exato.
7. Confirmar vínculo recíproco, auditoria e consumo da aprovação.
8. Revogar o grant, restaurar exatamente as claims anteriores e revogar tokens administrativos.

O navegador não cria claims, grants, aprovações ou vínculos.

## Sequência dos funcionários

1. Administrador principal individual.
2. Contingência administrativa, mantida isolada e sem capacidade de representar terceiros.
3. Um assistente piloto com baixo risco operacional.
4. Demais administradores aprovados nominalmente.
5. Assistentes e demais funcionários, um por vez ou em lotes pequenos.
6. Clientes do Portal, em procedimento separado e com validação de empresas/CNPJs autorizados.

Dentro de cada lote, o próximo usuário só avança depois de login, perfil, Processos, Demandas e auditoria do anterior serem aprovados.

## Gmail individual novo ou alterado

- O administrador registra o Gmail no cadastro operacional existente.
- A conta autenticada sem vínculo cria apenas uma solicitação, nunca um novo `users`.
- A identidade do funcionário é confirmada administrativamente antes da ativação.
- Mudança de Gmail exige bloquear o vínculo antigo, validar a nova conta e obter novas aprovações de uso único.
- O ID operacional, processos, demandas e históricos permanecem inalterados.
- O Gmail corporativo de contingência não pode ser usado para representar funcionários.

## Compatibilidade histórica

- Processos e Demandas continuam referenciando o ID operacional original.
- Nenhum documento histórico é reatribuído durante a migração de identidade.
- Referências por nome permanecem históricas e não são conciliadas automaticamente.
- Cadastros inativos ou duplicados permanecem preservados para auditoria até uma migração de dados separadamente aprovada.
- Filtros usam o diretório ativo por UID e apresentam referências legadas em área separada.

## Homologação por usuário

Após cada ativação:

1. validar login individual e resolução do mesmo ID operacional;
2. confirmar perfil, status e ausência de PIN/segredos na resposta;
3. validar Dashboard e visão de Processos;
4. validar edição própria/coletiva e bloqueio de processos alheios;
5. validar Demandas, Financeiro, Gestão de Equipes, Portal e Fiscal conforme o perfil;
6. confirmar auditoria com Auth UID e ID operacional reais;
7. encerrar e repetir o login antes de aprovar o checkpoint.

## Rollback independente

1. Interromper o lote e manter aplicativo/regras no último estado estável.
2. Criar nova aprovação nominal para `ROLLBACK_IDENTITY_LINK`, referenciando a operação original.
3. Confirmar que o estado atual ainda corresponde à auditoria e ao backup.
4. Executar rollback autenticado por grant separado.
5. Confirmar restauração dos campos anteriores e auditoria de rollback.
6. Restaurar claims/grants do executor e revogar tokens temporários.
7. Revalidar a contingência antes de retomar o lote.

Se o estado divergir, o rollback automático deve permanecer bloqueado; a restauração manual exige nova análise e autorização específica.

## Retomada após interrupção

- Operações não iniciadas deixam usuário e ponteiro inalterados.
- Repetir a mesma operação já concluída retorna estado idempotente e não duplica vínculo ou auditoria.
- Aprovação consumida não pode ser reutilizada por outro ID de operação.
- Retomada usa o checkpoint para pular usuários já aprovados e reavaliar versões dos pendentes.
- Qualquer mudança de `updateTime`, conta, perfil, Gmail ou vínculo invalida a autorização anterior.

## Critérios objetivos de interrupção

- projeto ou ambiente diferente do autorizado;
- administrador principal ou contingência sem acesso comprovado;
- conta Auth ausente, desativada ou sem titularidade confirmada;
- cadastro operacional ausente, inativo ou com perfil divergente;
- vínculo parcial, duplicado, conflitante ou alterado após o backup;
- operação sem aprovação nominal válida e de uso único;
- grant ou claim temporária ausente, vencida, ampla ou impossível de revogar;
- falha na transação, auditoria, consumo da aprovação ou restauração das claims;
- falha de login ou autorização em qualquer módulo crítico;
- tentativa de publicar Rules antes de concluir a preparação mínima dos usuários;
- ausência de janela e responsável disponível para rollback.

## Autorizações expressas separadas

O proprietário deve autorizar individualmente:

1. leitura oficial para inventário e backup;
2. criação ou alteração de cada conta Auth;
3. criação de cada aprovação e vínculo;
4. claims e grant temporários do executor;
5. rollback de cada operação, quando necessário;
6. merge do PR;
7. rollout do aplicativo;
8. publicação das Firestore Rules;
9. desativação da contingência.

Nenhuma dessas autorizações implica automaticamente as demais.
