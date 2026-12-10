# Auditoria de segurança do Firestore

## Escopo e evidências

- Projeto analisado: `studio-4435305402-8a684`.
- Regras implantadas lidas pelo Firebase MCP: modelo genérico de lojas, limitado a `stores`, `users`, `customers`, `products`, `sales` e `children`.
- Regras anteriormente versionadas: protegiam `users`, `accessProfiles` e coleções fiscais, mas possuíam fallback de leitura e escrita para qualquer usuário autenticado.
- O Firebase MCP não disponibilizou histórico de releases ou autoria das regras. Portanto, não foi possível determinar quando ou por quem as regras implantadas foram publicadas.

## Causa da divergência

O arquivo `firebase.json` aponta para `firestore.rules`, mas rollouts do App Hosting não publicam regras Firestore. O repositório e o banco evoluíram de forma independente. As regras implantadas pertencem a outro modelo de dados, enquanto o arquivo local manteve um fallback temporário incompatível com menor privilégio.

## Modelo de identidade

O Firestore reconhece `request.auth.uid` e o resolve por `authIdentityLinks/{authUid}` para um cadastro `users/{operationalUserId}` recíproco e ativo. A identidade armazenada no navegador não participa da autorização. Processos, demandas e auditorias continuam registrando o ID operacional estável.

## Matriz de permissões

| Coleção | Administrador/Sócio ativo | Funcionário ativo | Cliente ativo | Admin SDK |
| --- | --- | --- | --- | --- |
| `users` | leitura e gestão | leitura da equipe | próprio documento | não limitado pelas regras |
| `accessProfiles` | leitura e gestão | leitura | negado | não limitado |
| `clients` | CRUD | leitura/criação/edição; exclusão apenas por Supervisor | somente CNPJ em `cnpj`/`allowedCnpjs` | não limitado |
| `processes` | CRUD | leitura por UID/Geral; criação para cliente existente; edição sem trocar empresa/origem; transferência apenas por Supervisor ou Contador/Gestor; sem exclusão | negado | não limitado |
| `processAuditLogs` | leitura/criação | cria somente para processo visível, com `actorId` igual ao ID operacional resolvido; imutável | negado | não limitado |
| `tasks` | CRUD | demanda pública ou UID criador/responsável; empresa/criador/origem imutáveis; transferência apenas por Supervisor ou Contador/Gestor | somente demanda `PORTAL_CLIENTE` da empresa vinculada | não limitado |
| `tasks/*/comments` | CRUD | leitura em tarefa visível; cria com próprio UID | conforme tarefa visível | não limitado |
| `taskAuditLogs` | leitura/criação | cria somente para demanda visível, com `actorId` igual ao UID autenticado; imutável | negado | não limitado |
| `funcionarios` | CRUD | CRUD operacional | leitura por CNPJ vinculado | não limitado |
| `clientAccesses` | CRUD | somente Supervisor ou Contador/Gestor | negado | não limitado |
| `notifications` | CRUD | CRUD operacional | próprio UID | não limitado |
| `contracts`, `payables`, `receivables` | CRUD | somente Contador/Gestor | negado | não limitado |
| `financeAuditLogs` | leitura/criação imutável | somente Contador/Gestor, com ID operacional resolvido | negado | não limitado |
| `board_configs` | leitura e gestão | leitura; gestão por Supervisor | negado | não limitado |
| `obligation_groups`, `officeSettings`, `settings` | CRUD | somente Supervisor ou Contador/Gestor | negado | não limitado |
| Demais operacionais inventariadas | CRUD | CRUD operacional | negado | não limitado |
| Coleções fiscais Contora | negado no SDK cliente | negado | negado | rotas server-side autorizadas |
| Coleções desconhecidas | negado | negado | negado | não limitado |

Coleções operacionais inventariadas: `alvaras`, `analisesFiscais`, `certidoes`, `certifications`, `contracts`, `financeAuditLogs`, `generated_documents`, `installments`, `irpf_declarations`, `irpf_stages`, `legalizacoes`, `letterheadAssets`, `obligation_groups`, `officeSettings`, `payables`, `processoModelos`, `receivables`, `settings`, `societaryAlterations` e `societaryOpenings`.

## Compatibilidade das consultas

- Processos e Dashboard usam consultas que incluem somente responsável, auxiliar ou `Geral` para funcionários comuns.
- Demandas, agenda, calendário e mobile usam `restrita == false`, criador UID ou responsável UID.
- Administradores e sócios preservam consultas completas.
- Consultas do Portal continuam filtradas por CNPJ e origem.
- Documentos legados de Processos que armazenam nome não autorizam funcionários por coincidência; permanecem visíveis a administradores para correção manual.
- Demandas legadas sem o campo booleano `restrita` não aparecem para funcionários comuns. Devem ser classificadas manualmente antes da publicação; nenhuma migração automática foi executada.
- Usuários clientes legados preservam acesso ao CNPJ primário. Vínculos adicionais exigem revisão administrativa que grave `allowedCnpjs` e `clientIds`.
- A geração em massa por Grupos consulta todos os processos para evitar duplicidade. Essa operação continua compatível para administradores e sócios; para funcionários comuns, a leitura ampla é intencionalmente negada. A evolução segura é mover a verificação de unicidade para uma rota server-side autorizada ou restringir formalmente a geração a perfis administrativos, sem ampliar a leitura de processos.

## Validação local

- 28 testes de regras executados contra o Firestore Emulator com SDK cliente e dados fictícios.
- 3 testes integrados de Auth, Firestore, resolução por ponteiro e rotas fiscais executados nos Emulators.
- 75 testes unitários existentes aprovados.
- TypeScript, build Next.js e `git diff --check` aprovados.
- Nenhuma regra foi publicada e nenhum dado oficial foi lido ou alterado pelos testes.

## Admin SDK

As rotas fiscais usam `firebase-admin` no servidor e não são submetidas às regras do SDK cliente. Elas mantêm validação própria de token, perfil e empresa. Artefatos, configurações, documentos e webhooks fiscais permanecem negados diretamente no Firestore Web SDK.

## Publicação independente proposta

1. Fazer backup e registrar a versão atual das regras.
2. Inventariar, somente por consultas administrativas autorizadas, demandas sem `restrita` e clientes multiempresa sem `allowedCnpjs`.
3. Corrigir os documentos legados por procedimento revisado e autorizado separadamente.
4. Validar em homologação com contas reais de cada perfil.
5. Publicar exclusivamente regras com `firebase deploy --only firestore:rules --project studio-4435305402-8a684` após aprovação explícita.
6. Monitorar erros `permission-denied` e os módulos críticos antes de qualquer rollout App Hosting.

## Recuperação

1. Manter uma cópia da versão de regras previamente implantada e seu identificador de release.
2. Em bloqueio operacional, republicar somente a versão anterior das regras.
3. Não alterar documentos para contornar regras durante o incidente.
4. Confirmar login, Dashboard, Processos, Demandas, Clientes, Portal e rotas fiscais após a recuperação.

## Riscos restantes

- A publicação depende da classificação manual das demandas legadas sem `restrita`.
- Clientes multiempresa legados precisam receber listas escalares revisadas; mapas em `empresasVinculadas` não são adequados para autorização em regras.
- Coleções operacionais sem vínculo empresarial explícito continuam disponíveis para todos os funcionários ativos. Segregação interna adicional exige adicionar `companyId`/departamento aos documentos e às consultas.
- Exclusão da identidade operacional baseada em `localStorage` requer evolução posterior da experiência de seleção; ela deixou de ser fonte de autorização, mas ainda influencia apresentação.
- As permissões editáveis de `accessProfiles` não podem ser consultadas por nome dentro das regras, e o documento `users/{uid}` não possui `accessProfileId` nem permissões efetivas materializadas. As regras aplicam somente os perfis padrão comprovados no código. Para customização segura, é necessário gravar um identificador estável de perfil ou claims/permissões no usuário autenticado.
- Contas Firebase compartilhadas continuam incompatíveis com responsabilização individual. A interface não permite mais selecionar outra identidade, mas cada colaborador ainda precisa de conta Auth própria e vínculo administrativo recíproco antes da adoção.
- Os documentos operacionais e financeiros não possuem vínculo de escritório/tenant uniforme. Por isso, foi possível bloquear clientes entre si e preservar `clienteId` em processos/demandas, mas não segmentar funcionários por empresa sem decisão de negócio e migração de dados.
- Os registros de auditoria agora são imutáveis e exigem o UID autenticado, porém nem toda mutação antiga cria obrigatoriamente um log na mesma operação. Garantia de auditoria atômica exige IDs determinísticos ou uma rota server-side que escreva dado e log em conjunto.
