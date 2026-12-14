# Transição para identidade Firebase individual

## Autoridade escolhida

O documento operacional continua em `users/{operationalUserId}` para preservar processos, demandas, auditorias e responsabilidades existentes. O vínculo individual usa `authIdentityLinks/{authUid}.operationalUserId` e exige reciprocidade em `users/{operationalUserId}.authUid`. Nome e e-mail não são usados para vinculação automática.

Durante a transição, um documento legado em `users/{authUid}` sem o campo `authUid` permanece aceito como contingência. Essa compatibilidade não cria documentos, não altera perfil e não concede acesso por PIN.

## Resolução

1. O servidor valida o ID token e revogação da conta Firebase.
2. Busca o ponteiro `authIdentityLinks/{authUid}`.
3. Carrega exatamente `users/{operationalUserId}` e exige `authUid` recíproco.
4. Sem ponteiro, aceita apenas a contingência legada `users/{authUid}` sem vínculo conflitante.
5. Ponteiro ausente, falsificado, não recíproco ou usuário inativo é bloqueado.
6. A resposta remove PIN, senha e hashes e usa `Cache-Control: private, no-store`.
7. O navegador recebe uma única identidade resolvida e não pode substituí-la por outro usuário.

## Compatibilidade com as regras

As regras resolvem o ponteiro pelo Auth UID, confirmam a reciprocidade no cadastro operacional e usam o ID operacional em Processos, Demandas, notificações e auditorias. Leituras e escritas diretas em `authIdentityLinks` são negadas ao Web SDK; o provisionamento futuro deve ocorrer por procedimento administrativo via Admin SDK.

Custom claims não foram escolhidos porque exigiriam mutação no Firebase Authentication, renovação de token e duplicariam dados de perfil no token. O ponteiro revogável é a alteração mínima compatível com IDs operacionais legados. Um segundo Auth UID apontando para o mesmo usuário falha porque não satisfaz `users/{operationalUserId}.authUid == request.auth.uid`.

## Preparação de produção ainda necessária

- Criar as contas individuais somente após aprovação nominal.
- Registrar `authUid` por procedimento administrativo auditado e com verificação de unicidade.
- Não associar por nome ou e-mail.
- Testar uma conta administrativa de contingência antes de remover o acesso compartilhado.
- Publicar aplicativo e regras em etapas separadas, com rollback independente.
