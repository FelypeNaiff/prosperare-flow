npm run dev# Firebase Studio

This is a NextJS starter in Firebase Studio.

To get started, take a look at src/app/page.tsx.
// Teste de sincronização com o novo ambiente de desenvolvimento.

## Diretriz de dados cadastrais

Sempre que uma informação cadastral puder ser obtida por API pública confiável, o FLOW deve oferecer preenchimento automático, com validação de contrato, timeout, cache e mensagens sanitizadas. O usuário deve poder conferir e editar todos os valores antes de salvar; dados já confirmados não podem ser sobrescritos silenciosamente. Indisponibilidade externa nunca bloqueia o preenchimento manual.

Consultas reutilizáveis devem ser centralizadas em `src/lib/registry` e expostas ao navegador por rotas autenticadas. Nunca enviar tokens Contora, certificados, credenciais Firebase ou senhas a serviços cadastrais. Inscrição estadual não substitui inscrição municipal, CNAE não substitui código de tributação da NFS-e e regime tributário só pode ser sugerido quando a fonte o confirmar explicitamente.
