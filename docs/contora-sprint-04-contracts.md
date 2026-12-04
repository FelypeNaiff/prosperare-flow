# Contora — contratos confirmados na Sprint 04

## Complementos confirmados pelo suporte

- A competência da NFS-e é enviada exclusivamente em `payload.service.competence`, no formato civil `YYYY-MM-DD`. A Contora informou que converte o valor para `dCompet` da DPS.
- A consulta de convênio municipal usa `GET /api/v1/companies/{company}/nfse/adn-convenio/{city_code}`, vinculada à empresa e ao certificado A1 ativo.
- Códigos IBGE usados: Macapá/AP `1600303`, Santana/AP `1600600` e Mazagão/AP `1600402`.
- Rejeições, inclusive E0037 e E0039, são apresentadas com o texto retornado pelo fornecedor, sem interpretação inventada, sem concluir indisponibilidade em produção e sem fallback de ambiente.

Esses itens complementam o contrato público da API e foram informados oficialmente pelo suporte técnico/engenharia da Contora.

## Certificados

- Aceito o A1 da própria empresa emitente.
- Aceito o A1 da matriz para filial, ou vice-versa, quando ambas possuem a mesma raiz de CNPJ.
- Não há suporte atual para emissão por procuração com certificado pertencente a raiz de CNPJ diferente.
- A autorização de um funcionário no FLOW não substitui nem altera a titularidade do certificado.
- O certificado continua sendo cadastrado somente no console Contora. O FLOW não recebe PFX, não procura certificados locais e não armazena senha.

## Declarações de segurança do fornecedor

Segundo informações fornecidas pela Contora, e **não verificadas por auditoria independente do FLOW**, a custódia utiliza AES-256-GCM em repouso, senha criptografada separadamente, isolamento por empresa, materialização temporária para assinatura, exclusão temporária após o uso, backups diários, exclusão mediante solicitação e política de descarte após cancelamento/inatividade de 60 dias. Nenhuma certificação de segurança adicional é presumida por este registro.

## Proteções operacionais

- Firebase permanece exclusivamente no Emulator com projeto `demo-*`.
- `CONTORA_ENVIRONMENT=homologacao`.
- `CONTORA_PRODUCTION_ENABLED=false`.
- `CONTORA_NFSE_COMPETENCE_CONFIRMED=true` é permitido somente no perfil local de homologação após a validação automatizada de `service.competence`.
- Não existe fallback automático para produção.
- Cadastro, transmissão e cancelamento reais exigem ação e confirmação manual do responsável.
