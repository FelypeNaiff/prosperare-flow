# Prosperare Agent Windows 0.1.0

Primeira versão segura do agente local do PROSPERARE FLOW. O núcleo usa Node.js LTS, faz somente conexões HTTPS de saída e não abre portas públicas. O shell compacto `ProsperareAgent.ps1` oferece Conectar, Pausar e Desconectar; a inicialização automática não é ativada por padrão.

## Limites desta versão

- Executor explícito único: `DIAGNOSTIC_DEVICE`.
- Não acessa e-CAC, CALIMA, FGTS Digital, SPED, Google Drive ou qualquer portal governamental.
- Não usa certificados, chaves privadas, CAPTCHA, MFA ou arquivos pessoais.
- Não executa shell, PowerShell, scripts importados ou instruções de modelos de IA recebidas do FLOW.
- As capacidades de navegador e integrações fiscais permanecem desativadas.

## Dependência e instalação manual autorizada

1. Instale Node.js LTS no Windows 10/11 por procedimento administrativo aprovado.
2. Copie esta pasta para um diretório local do usuário.
3. Abra PowerShell na pasta e execute `Set-ExecutionPolicy -Scope Process Bypass` somente para esta sessão, se a política local exigir.
4. Execute `powershell -ExecutionPolicy Bypass -File .\ProsperareAgent.ps1`.
5. No FLOW publicado, abra **Agentes e Automações → Dispositivos Windows → Gerar pareamento**.
6. Em PowerShell, execute `node .\agent.mjs pair CODIGO_TEMPORARIO`. O token é armazenado pelo Windows DPAPI em `%LOCALAPPDATA%\ProsperareAgent\agent-token.dpapi` e nunca é gravado no código-fonte.
7. Aguarde a aprovação administrativa na Central e use **Conectar**.

O agente permanece `PENDING_APPROVAL` após o pareamento. A aprovação, pausa, bloqueio e revogação acontecem exclusivamente no backend autenticado do FLOW.

## Atualização e remoção

Para atualizar, pare o agente, substitua os arquivos pela versão publicada e confira o SHA-256 do pacote. O token local permanece separado. Para remover, use **Desconectar**, encerre a janela e remova manualmente a pasta do agente e `%LOCALAPPDATA%\ProsperareAgent`; a revogação deve ser feita antes na Central.

Esta distribuição não é apresentada como assinada digitalmente. Um instalador assinado será uma etapa posterior, após aprovação de empacotamento e certificado de assinatura.
