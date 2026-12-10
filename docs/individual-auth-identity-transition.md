# Transição para identidade Firebase individual

## Autoridade escolhida

O documento operacional continua em `users/{operationalUserId}` para preservar processos, demandas, auditorias e responsabilidades existentes. O campo opcional `authUid` cria o vínculo individual com Firebase Authentication. Nome e e-mail não são usados para vinculação automática.

Durante a transição, um documento legado em `users/{authUid}` sem o campo `authUid` permanece aceito como contingência. Essa compatibilidade não cria documentos, não altera perfil e não concede acesso por PIN.

## Resolução

1. O servidor valida o ID token e revogação da conta Firebase.
2. Busca `users/{authUid}` para compatibilidade legada.
3. Busca no máximo dois documentos com `authUid == token.uid`.
4. Zero vínculos, múltiplos vínculos ou usuário inativo são bloqueados.
5. A resposta remove PIN, senha e hashes e usa `Cache-Control: private, no-store`.
6. O navegador recebe uma única identidade resolvida e não pode substituí-la por outro usuário.

## Compatibilidade com a branch de regras

A branch `codex/firestore-security-audit` atualmente resolve `users/{request.auth.uid}`. Ela é compatível apenas com a contingência legada em que o ID do documento já é o Auth UID. Antes de publicar as regras com documentos `users/{operationalUserId}`, a função `user()` deverá resolver um ponteiro imutável e administrativo, ou validar um claim com `operationalUserId`, e confirmar que `users/{operationalUserId}.authUid == request.auth.uid`.

O Firestore Rules não executa consulta por campo para localizar `authUid`. Portanto, não se deve publicar a política supondo que `where("authUid", "==", request.auth.uid)` esteja disponível nas regras. A decisão entre claim e documento-pointeiro precisa ser revisada junto da matriz de migração; nenhuma dessas estruturas é criada nesta etapa.

## Preparação de produção ainda necessária

- Criar as contas individuais somente após aprovação nominal.
- Registrar `authUid` por procedimento administrativo auditado e com verificação de unicidade.
- Não associar por nome ou e-mail.
- Testar uma conta administrativa de contingência antes de remover o acesso compartilhado.
- Publicar aplicativo e regras em etapas separadas, com rollback independente.
