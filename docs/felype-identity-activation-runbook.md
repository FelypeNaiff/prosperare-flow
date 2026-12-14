# Ativação individual de FELYPE — runbook controlado

Este documento prepara uma futura operação administrativa. Ele não autoriza nem executa alterações no Firebase oficial.

## Escopo confirmado

- Projeto: `studio-4435305402-8a684`
- Auth UID: `ZmkUQH6UULeieOeQqrmpJARK76B2`
- ID operacional: `ZmkUQH6UULeieOeQqrmpJARK76B2`
- Cadastro esperado: `FELYPE NAIFF`, `ADMINISTRADOR`, `ATIVO`
- Validade recomendada da aprovação: 15 minutos

## Identificadores reservados

Os identificadores definitivos devem ser registrados na autorização expressa antes da execução:

- Aprovação de vínculo: `felype-bootstrap-link-approval-<UTC>`
- Operação de vínculo: `felype-bootstrap-link-operation-<UTC>`
- Aprovação de rollback: `felype-bootstrap-rollback-approval-<UTC>`
- Operação de rollback: `felype-bootstrap-rollback-operation-<UTC>`

Nenhum identificador pode ser reutilizado.

## Leituras prévias

1. Confirmar projeto ativo e identidade da conta executora.
2. Ler metadados da conta Auth de FELYPE sem exibir tokens ou credenciais.
3. Copiar para backup controlado, incluindo `updateTime`:
   - `users/ZmkUQH6UULeieOeQqrmpJARK76B2`
   - `authIdentityLinks/ZmkUQH6UULeieOeQqrmpJARK76B2`, inclusive a confirmação de ausência
   - `identityLinkAdminGrants/ZmkUQH6UULeieOeQqrmpJARK76B2`, inclusive a confirmação de ausência
   - aprovação e auditoria com os identificadores reservados, inclusive a confirmação de ausência
   - custom claims atuais da conta, sem registrar token de sessão
4. Confirmar que `users.authUid` está ausente e que não existe outro `users` com o mesmo `authUid`.
5. Confirmar que não existe outro `authIdentityLinks` apontando para o ID operacional.
6. Interromper se qualquer documento ou `updateTime` mudar entre a aprovação e a execução.

## Aprovação administrativa futura

O documento deve ser criado por ferramenta administrativa confiável, nunca pelo navegador:

```json
{
  "status": "APPROVED",
  "action": "CREATE_IDENTITY_LINK",
  "authUid": "ZmkUQH6UULeieOeQqrmpJARK76B2",
  "operationalUserId": "ZmkUQH6UULeieOeQqrmpJARK76B2",
  "approvedByAuthUid": "ZmkUQH6UULeieOeQqrmpJARK76B2",
  "approvedByOperationalUserId": "ZmkUQH6UULeieOeQqrmpJARK76B2",
  "approvalReference": "referência imutável da autorização expressa",
  "createdAt": "timestamp do servidor",
  "expiresAt": "timestamp do servidor + até 15 minutos"
}
```

A ativação aceita somente `APPROVED`, exige timestamps válidos e consome o documento na mesma transação do vínculo e da auditoria. O resultado esperado é `CONSUMED`, com `consumedAt`, `consumedByOperationId` e `executorAuthUid`.

## Bootstrap temporário

1. Obter autorização expressa separada para alterar custom claims.
2. Salvar integralmente as claims anteriores.
3. Acrescentar temporariamente, sem apagar claims preexistentes:
   - `identityLinkAdmin: true`
   - `operationalUserId: ZmkUQH6UULeieOeQqrmpJARK76B2`
4. Criar, pela mesma ferramenta administrativa confiável, `identityLinkAdminGrants/ZmkUQH6UULeieOeQqrmpJARK76B2` com:
   - `status: ACTIVE`
   - `executorAuthUid` e `operationalUserId` iguais aos identificadores confirmados de FELYPE
   - `allowedActions` limitado às operações nominalmente autorizadas
   - `approvedByAuthUid` e `approvalReference` verificáveis
   - `createdAt` no servidor e `expiresAt` em até 15 minutos
5. Revogar o token anterior ou exigir nova autenticação para receber as claims atualizadas.
6. Confirmar que a Gestão de Equipes informa autorização administrativa efetiva; sem claim e grant válidos o botão de ativação permanece desabilitado.
7. Executar a ativação somente no ambiente administrativo explicitamente habilitado para o projeto exato.
8. Confirmar reciprocidade entre `authIdentityLinks/{authUid}` e `users/{operationalUserId}.authUid`.
9. Confirmar a auditoria e o consumo da aprovação.
10. Marcar o grant como `REVOKED` ou removê-lo pela ferramenta administrativa confiável.
11. Remover apenas as claims temporárias, restaurando exatamente as claims anteriores.
12. Revogar os tokens usados na janela administrativa e exigir nova autenticação.

O navegador não cria claims, grants, aprovações ou vínculos. A interface apenas envia a confirmação nominal e utiliza a janela administrativa que já foi aberta externamente por executor confiável.

## Conferência funcional

Antes de alterar regras ou retirar a contingência atual:

1. Testar login individual em homologação.
2. Confirmar que a identidade resolvida mantém o ID operacional original.
3. Confirmar perfil `ADMINISTRADOR`, status `ATIVO` e ausência de PIN na resposta.
4. Verificar Dashboard, Processos, Demandas, Gestão de Usuários e rotas fiscais somente em leitura.
5. Manter o acesso de contingência até a conclusão e aprovação nominal dos testes.

## Rollback independente

1. Criar nova aprovação, dentro de outra janela curta, com `action: ROLLBACK_IDENTITY_LINK` e `sourceOperationId` igual à operação original.
2. Confirmar que link, usuário e auditoria ainda correspondem ao estado criado pela operação original.
3. Executar rollback administrativo autenticado.
4. Confirmar restauração dos valores anteriores e auditoria `IDENTITY_LINK_ROLLED_BACK`.
5. Se o estado divergir, não forçar: interromper e restaurar manualmente somente após comparar backup, auditoria e `updateTime`.
6. Se o login individual falhar, manter ou recuperar o acesso pela contingência previamente validada; não alterar regras durante o incidente.

## Critérios de interrupção

- Projeto ativo diferente de `studio-4435305402-8a684`.
- Conta Auth ausente, desativada ou titularidade não confirmada.
- Cadastro operacional ausente, inativo ou não administrador.
- Vínculo existente, parcial, duplicado ou conflitante.
- `updateTime` diferente do backup aprovado.
- Aprovação ausente, vencida, revogada, cancelada, consumida ou com validade superior à configurada.
- Grant administrativo ausente, vencido, revogado, destinado a outro executor ou sem a ação requerida.
- Claims anteriores não registradas ou impossíveis de restaurar.
- Executor sem claim temporária verificável ou com vínculo recíproco inconsistente.
- Falha na auditoria, no consumo atômico ou na validação em homologação.

## Autorizações futuras separadas

### Somente leitura

- Consultar conta Auth, usuário operacional, vínculos, aprovações, auditorias e `updateTime`.

### Alterações no Firebase Auth

- Conceder claims temporárias preservando o estado anterior.
- Revogar tokens para atualização das claims.
- Restaurar claims e revogar novamente a sessão administrativa.

### Alterações no Firestore

- Criar aprovação curta e nominal.
- Executar transação de vínculo e auditoria.
- Criar aprovação distinta e executar rollback, se necessário.

### Publicação

- Merge do PR, publicação das Firestore Rules e rollout do aplicativo exigem autorizações independentes e não fazem parte deste runbook de preparação.
