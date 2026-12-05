# PROSPERARE FLOW — Contora — relatório da Sprint 03

Data da validação: 30/11/2026. Branch: `feature/contora-fiscal-integration`.

## Resultado

O ambiente local de homologação está operacional com Firebase Authentication Emulator e Firestore Emulator no projeto isolado `demo-prosperare-flow`. O FLOW foi validado com sessões reais do emulador nas rotas `/fiscal/nfse` e `/portal/nfse`. Nenhuma escrita foi feita no Firebase remoto e nenhuma operação mutável foi enviada à Contora.

Produção Contora continua bloqueada. O modo local exige simultaneamente projeto `demo-*`, hosts dos dois emuladores e `FISCAL_LOCAL_SIMULATION=true`; configuração incompleta falha antes de acessar Firestore.

## Pré-requisitos

- Node.js 24.18.0 e npm 11.16.0: instalados.
- Java Temurin/OpenJDK 21.0.13 LTS: instalado.
- Firebase CLI 15.37.0: instalado como dependência de desenvolvimento do projeto.
- Não é necessária instalação global, projeto Firebase remoto ou conta de serviço.

## Inicialização local

Em terminais separados, na raiz do repositório:

```powershell
npm run firebase:emulators
npm run firebase:seed
npm run dev:emulator -- -p 3002
```

Verificações repetíveis:

```powershell
npm run firebase:verify
npm run flow:verify-emulator
```

URLs:

- FLOW: `http://127.0.0.1:3002`
- Emulator UI: `http://127.0.0.1:4000`
- Authentication Emulator: `127.0.0.1:9099`
- Firestore Emulator: `127.0.0.1:8080`

## Acesso de teste

- Equipe: `admin.local@prosperare.test`
- Cliente: `cliente.local@prosperare.test`
- Senha local comum: `FlowLocal#2026`
- PIN da identidade operacional: `1234`

Essas credenciais existem somente no Authentication Emulator. O seed cria duas empresas explicitamente fictícias e marcadas `localTestOnly`, uma vinculada ao cliente e outra usada para provar isolamento.

## Variáveis

O arquivo `.env.emulator` contém somente valores locais não secretos: projeto demo, hosts/portas dos emuladores, sinalizadores Firebase e simulação fiscal. `.env.example` documenta as mesmas chaves. Credenciais existentes em `.env.local` não foram impressas nem sobrescritas.

## Cobertura municipal Contora

Foram confirmados o contrato `GET /utils/nfse-coverage/{city_code}` e os códigos IBGE antes da execução. As únicas chamadas remotas desta sprint foram dois GETs autenticados na homologação:

| Município | Código | HTTP | Padrão | Provider | Verificado |
|---|---:|---:|---|---|---|
| Macapá/AP | 1600303 | 200 | `nacional` | `null` | `false` |
| Santana/AP | 1600600 | 200 | `nacional` | `null` | `false` |

A resposta não retornou campos de disponibilidade de homologação, emissão ou cancelamento, nem requisitos municipais específicos. Portanto, o resultado comprova apenas uma classificação indicativa de cobertura no padrão nacional. Não comprova autorização do contribuinte, disponibilidade operacional ou habilitação municipal.

## Interface e fluxo funcional verificados

- Login do administrador no Authentication Emulator, seleção de identidade e PIN.
- Seleção das duas empresas no painel administrativo.
- Exibição e conferência de razão social, CNPJ, regime, inscrição municipal, município, código IBGE e endereço.
- Configuração fiscal, vínculo local simulado, teste de conexão simulado e situação do certificado.
- Criação de rascunho local, histórico e transmissão simulada até `Autorizada`/`SIM-000001`.
- Geração, persistência em chunks, recuperação e verificação SHA-256 de XML e PDF simulados, ambos marcados sem validade fiscal.
- Portal do cliente limitado à empresa vinculada; ações administrativas de configuração, vínculo e certificado não são exibidas.
- Tentativa de ler a segunda empresa pelo cliente retorna 403.
- Upload de PFX permanece desativado no modo local.
- Produção é rejeitada pela validação e pelo serviço.

## Correções e proteções implementadas

- Firebase Client parametrizado e conectado a Auth/Firestore Emulator.
- Firebase Admin sem fallback silencioso para o projeto real; runtime exige `FIREBASE_PROJECT_ID` explícito.
- Falha segura se modo emulador estiver incompleto ou apontar para projeto sem prefixo `demo-`.
- `firebase.json`, `.firebaserc`, scripts npm, seed e verificadores locais.
- Timeout de inicialização de Auth para a interface não ficar permanentemente bloqueada por um listener indisponível.
- Simulação fiscal local separada da Contora: nenhuma operação mutável chega ao provedor.
- Armazenamento de artefatos com tamanho, número de chunks e SHA-256; leitura valida integridade antes de devolver o arquivo.
- Formulário administrativo apresenta os dados necessários da empresa piloto e destaca pendências.
- Certificado local desabilitado e orientação para cadastro manual no console Contora.

## Testes executados

- `npm run firebase:verify`: Auth, persistência, vínculos e regras Firestore aprovados.
- `npm run flow:verify-emulator`: sessão, empresa própria, isolamento 403, idempotência concorrente, transmissão simulada, XML/PDF e bloqueio de produção aprovados.
- Suíte TypeScript completa: 18 testes aprovados, 0 falhas.
- `npx tsc --noEmit`: aprovado.
- `npm run build`: aprovado, 75 páginas geradas; rotas fiscais dinâmicas incluídas.
- Interface autenticada validada no navegador local para administrador e cliente.

## Empresa piloto

1. Copiar `scripts/pilot-company.example.json` para `scripts/pilot-company.json`.
2. Preencher somente dados confirmados pelo responsável: razão social, CNPJ, regime, endereço, município, código IBGE, inscrição municipal e demais campos.
3. Executar `npm run pilot:emulator -- scripts/pilot-company.json` com os emuladores ativos.
4. Abrir `/fiscal/nfse`, selecionar a empresa e conferir todos os campos.

O script recusa placeholders, CNPJ sem 14 dígitos e qualquer execução fora do emulador `demo-*`. Ele não consulta o banco produtivo e não cadastra empresa na Contora.

## Certificado e primeira emissão

Procedimento manual após autorização expressa:

1. Confirmar os dados fiscais da empresa piloto no FLOW local.
2. Vincular/cadastrar a empresa na Contora pelo procedimento autorizado.
3. Cadastrar o PFX manualmente no console da Contora; não enviar senha por chat.
4. No FLOW, atualizar a situação do certificado e conferir validade.
5. Criar e revisar o rascunho com dados reais confirmados.
6. Somente após nova confirmação, transmitir em homologação, consultar autorização, baixar XML/DANFSe e testar cancelamento.

Nenhuma dessas operações remotas mutáveis foi executada nesta sprint.

## Competência e limitações reais

O padrão nacional define `dCompet`/Data de Competência como a data da prestação e a trata como obrigatória. As regras nacionais também limitam competência futura e datas anteriores à adesão/autorização municipal ou à inscrição do contribuinte. Fontes oficiais: [documentação técnica atual da NFS-e](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual) e [guia atual do Emissor Público Nacional](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/guia-emissorpubliconacionalweb_snnfse-ern-v1-3.pdf).

O contrato público atual de rascunho da Contora verificado nas Sprints 02/03 não expõe campo explícito de competência. O FLOW não usa `additional_info` como substituto. Competência retroativa continua não suportada até a Contora indicar o campo oficial e as regras aplicáveis ao endpoint.

Pendências para produção: confirmação fiscal completa da piloto, habilitação municipal/contribuinte, vínculo remoto autorizado, certificado válido, webhook com segredo, credenciais Admin do ambiente definitivo, teste real de homologação com autorização expressa e revisão operacional antes de habilitar qualquer flag de produção.
