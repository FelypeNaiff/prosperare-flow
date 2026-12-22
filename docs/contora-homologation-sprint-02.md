# Contora — homologação Sprint 02

Validação realizada em 30/11/2026, sem criar empresa, certificado, rascunho, webhook ou documento remoto.

## Conexão

- `GET /api/v1/me`: HTTP 200.
- Token identificado pela API como `homologacao`, nome operacional `FLOW HOMO` e abilities `*`.
- Rate limit observado: 3.000 requisições; 2.999 restantes após a leitura.
- Token de produção vazio e produção bloqueada no FLOW.

## Firebase

- Projeto configurado no frontend: `studio-4435305402-8a684`.
- O repositório contém configuração de Firebase App Hosting, mas não classifica esse projeto como desenvolvimento/homologação/produção.
- Não há Firebase Emulator, `GOOGLE_APPLICATION_CREDENTIALS`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `gcloud` ou credencial padrão local disponível.
- Por segurança, o projeto deve ser tratado como potencialmente produtivo. Nenhuma leitura ou escrita administrativa foi realizada.
- Para homologação local, criar um projeto Firebase separado ou configurar Auth e Firestore Emulator e apontar o FLOW explicitamente para ele.

## Empresa piloto e Macapá

- O cadastro versionado confirma a identidade nominal da empresa, mas não substitui a validação do documento real na coleção `clients`.
- O código IBGE de Macapá deve ser confirmado no cadastro FLOW antes do vínculo; nenhum dado cadastral foi alterado.
- A documentação pública não traz regra específica de Macapá. Antes do cadastro remoto, consultar a cobertura pelo código IBGE usando `GET /utils/nfse-coverage/{city_code}` ou a página pública de cobertura.
- Para padrão nacional: código nacional de seis dígitos; carga total do Simples para ME/EPP ou percentuais aproximados federal/estadual/municipal para não optante; IM conforme CNC quando aplicável.
- A OpenAPI atual não possui campo explícito de competência no rascunho NFS-e. O FLOW não cria campo não documentado.

## Sequência operacional autorizada futuramente

1. Entrar no FLOW com perfil administrativo.
2. Selecionar o cadastro real da empresa piloto.
3. Conferir CNPJ, razão social, regime, UF, município/código IBGE e inscrição municipal.
4. Validar cobertura de Macapá na Contora.
5. Salvar configuração em homologação.
6. Somente após aprovação, executar o vínculo/upsert remoto.
7. Cadastrar o A1 pelo console Contora ou pelo upload server-side do FLOW, sem compartilhar senha no chat.
8. Criar rascunho com dados de teste revisados pela contabilidade.
9. Transmitir, consultar status/refresh, baixar XML/DANFSe e solicitar cancelamento em homologação.
