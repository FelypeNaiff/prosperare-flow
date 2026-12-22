# Fase 02 - análise segura do kit Contábil Sem Clique Autopilot

Status: análise concluída; importação administrativa ainda desativada por padrão.

## Escopo e proteção

O kit original permanece em `Contabil-Sem-Clique-Autopilot/`, fora do Git e fora do build público. Os ZIPs foram listados e lidos somente como arquivo; nenhum script, `.reg`, binário, navegador, certificado, portal ou operação fiscal foi executado. Não foi encontrado um texto de licença de redistribuição no `LEIA-ME.txt` ou no guia. Portanto, o FLOW armazena somente metadados derivados e hashes, aguardando autorização de licença para qualquer conteúdo adicional.

O guia informa que o material é independente, sem vínculo com Receita Federal, PGFN ou FGTS Digital, e descreve um fluxo baseado em Claude Desktop, Claude in Chrome, Chrome no Windows, certificados digitais, conectores de e-mail, PVAs do SPED e planilhas. Esses requisitos externos não são ativados pelo FLOW.

## Inventário e compatibilidade

| Skill | Conteúdo observado | Dependências declaradas/identificadas | Módulos FLOW relacionados | Adaptação e ordem |
|---|---|---|---|---|
| `autopilot-configuracao` | Configuração de escritório, pastas, certificado, e-mail e regras | Claude/memória; Chrome; certificado; e-mail | Configurações, Cadastro de empresas, Documentos, Processos, Demandas | Importar como configuração revisável, sem segredos. Ordem 1. |
| `gestao-escritorio-contabil` | Modelo de sistema de gestão e cadastro | Claude; template HTML; sistema externo | Cadastro de empresas, Processos, Demandas, Certidões, Parcelamentos | Mapear campos para módulos existentes; não criar sistema paralelo. Ordem 2. |
| `acesso-direto-ecac-certificado` | `SKILL.md` e dois modelos `.reg` | Windows, Chrome, privilégio administrativo, certificado A1/A3 | Nenhum módulo fiscal direto; operação assistida | Manter bloqueada. Nunca importar `.reg` nem alterar Registro do Windows. Ordem futura, somente aprovação explícita. |
| `situacao-fiscal-cnd` | Consulta de situação fiscal/CND e registro de pendências | Chrome, certificado/procuração, portal RFB, espera/captcha | Certidões Negativas, Análise Fiscal, Cadastro de empresas, Processos | Skill piloto em modo demonstração; somente dados fictícios e aprovação administrativa. Ordem 3. |
| `caixa-postal-ecac` | Leitura de lista da caixa postal sem abrir mensagens | Chrome, certificado/procuração, portal RFB | Processos, Demandas, Documentos | Dependente de configuração e representação; não acessar portal real. Ordem 4. |
| `fgts-digital-guias` | Conferência de guias contra folha | Chrome, procuração FGTS, portal FGTS, planilha | Departamento Pessoal, Documentos, Parcelamentos | Adaptar para leitura/importação de planilha; sem emissão ou pagamento. Ordem 5. |
| `sped-transmissao-recibo` | Validação, assinatura, transmissão, recibo e e-mail | PVA/Java, Chrome/Windows, certificado, e-mail, sistema contábil | Documentos, Processos, Demandas | Somente checklist/demonstração; assinatura e transmissão sempre bloqueadas. Ordem 6. |
| `reforma-cbs-ibs-ncm` | Classificação NCM e simulação tributária | Planilha, fonte legal externa e revisão humana | Análise Fiscal, Cadastro de empresas, Documentos | Importar somente estrutura de planilha e resultado revisável; não concluir classificação automaticamente. Ordem 7. |
| `guias-em-aberto-darf` | Consulta de débitos e geração de guia atualizada | Chrome, certificado/procuração, portal RFB/Simples, PDF | Parcelamentos, Documentos, Processos | Nenhuma emissão real; futuro fluxo de prévia com aprovação. Ordem 8. |
| `perdcomp-consulta` | Consulta de pedidos, compensações e valores | Chrome, certificado/procuração, portal RFB | Processos, Documentos, Análise Fiscal | Somente consulta controlada; sem retificar, cancelar, manifestar ou alterar dados bancários. Ordem 9. |
| `sped-prevalidador` | `SKILL.md` e scripts Python de pré-validação/recibo | Python, arquivos ECD/ECF, PVA | Documentos, Processos | Scripts são bloqueados pelo importador; futuro sandbox separado, com arquivo original preservado. Ordem 10. |
| `dp-tabelas-vigentes` | Tabelas de salário, INSS, IRRF, FGTS e fontes | Internet/fontes oficiais; planilha opcional | Departamento Pessoal, Documentos | Importar somente referência versionada e data de consulta; não substituir tabelas fiscais do FLOW. Ordem 11. |

## Skill piloto: certidões negativas

`autopilot-configuracao` é a dependência de contexto; `acesso-direto-ecac-certificado` é uma dependência externa opcional, mas permanece desativada; `situacao-fiscal-cnd` é o alvo funcional do piloto. O FLOW deve representar essa relação como:

`configuração administrativa -> pré-análise segura -> demonstração CND -> aprovação humana -> eventual execução assistida`

Nesta fase, a demonstração não navega no e-CAC, não lê CNPJ real, não usa certificado e não grava resultado fiscal real. A importação cria uma versão inativa e auditável, com análise pendente quando faltarem campos declarados ou houver dependência externa.

## Segurança implementada

- Limites de tamanho, quantidade, expansão e razão de compressão para ZIP.
- Rejeição de path traversal, duplicidades, links simbólicos, criptografia, compressão não suportada e extensões executáveis/perigosas.
- Bloqueio de marcadores de credenciais e chaves privadas.
- Conteúdo original não é copiado para o repositório ou para o build.
- Importações, versões e restaurações exigem administração e possuem auditoria server-side.
- Firestore nega acesso direto às coleções de skills e versões; somente a rota administrativa usa o Admin SDK.
- As 12 skills externas continuam desativadas e não configuradas.

## Ordem recomendada no FLOW

1. Configuração administrativa e catálogo de módulos.
2. Gestão de escritório mapeada ao cadastro existente.
3. Piloto não operacional de CND, com fixtures e revisão humana.
4. Caixa postal como consulta assistida sem abertura de mensagens.
5. DP/FGTS com planilha de entrada e conferência.
6. Documentos/SPED em modo checklist, sem assinatura/transmissão.
7. Demais consultas e simulações, cada uma com aprovação e sandbox próprios.

## Evidência local

O guia tem 21 páginas (versão 1.1, dezembro de 2026). O `LEIA-ME.txt` recomenda instalar os 12 ZIPs no Claude, começando pela configuração; essa instrução foi tratada como referência histórica do material, não como instrução de ativação no FLOW.
