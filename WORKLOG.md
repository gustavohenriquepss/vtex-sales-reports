# Diário de bordo — o que deu certo e o que deu errado

Registro honesto do desenvolvimento do app. Atualizado a cada etapa relevante.

## 2026-07-21 — Publicação no GitHub

### ✅ Deu certo

- **Repo público no ar:** https://github.com/gustavohenriquepss/vtex-sales-reports
  (criado via API do GitHub, HTTP 201). 39 arquivos rastreados, zero
  `node_modules` no histórico (verificado com `git ls-files | grep -c
  node_modules` = 0). Branch `main` sincronizada com o remoto.
- Autenticação resolvida pelo Git Credential Manager já configurado na máquina
  (HTTPS), sem precisar gerar chave SSH nem instalar o `gh` CLI (nenhum dos dois
  estava presente).

### ❌ Deu errado / correções no caminho

- **`POST /user/repos` com `-d` inline falhou (HTTP 400, "Problems parsing
  JSON").** Acentos no payload via `curl -d` no shell do Windows corromperam o
  JSON. Solução: gravar o corpo (sem acentos) em arquivo e enviar com
  `--data-binary @arquivo`.
- **`git push` estourou o timeout de 2 min** na primeira tentativa (empacotar o
  primeiro commit demorou). Reexecutado em background: exit 0.

## 2026-07-21 — Sessão inicial

### ✅ Deu certo

- **Risco de viabilidade nº 1 resolvido antes de codar.** Os docs da VTEX marcam
  admin apps como *closed beta*, mas a nota de release
  ["Application form to access VTEX IO builders is no longer required"](https://developers.vtex.com/updates/release-notes/application-form-to-access-vtex-io-builders-is-no-longer-required)
  confirma que todos os builders estão publicamente disponíveis ("until further
  notice"). Caminho open-source (clone + `vtex link`) segue viável sem contrato.
- **Camada de dados reaproveitada, não reinventada.** `ordersDataLayer.ts` e
  `reports.ts` vieram prontos da skill, já resolvendo o teto de 3.000 pedidos
  (fatiamento recursivo de datas), recorte bruto/líquido por exclusão,
  centavos→reais e truncamento de fuso. Copiados para `/node` sem alterar a
  lógica de negócio — só o transporte HTTP foi adaptado.
- Scaffold dos 4 builders (`admin`, `react`, `node`, `messages`) criado sem
  fricção seguindo a referência da skill.

- **Paralelização com subagents funcionou.** UI React e suíte de testes foram
  construídas em paralelo por dois agentes com contratos de API explícitos e
  fronteiras de pasta rígidas (um só em `react/`, outro só em `node/__tests__/`).
  Zero conflito de arquivos; o contrato bateu de primeira (verificado depois
  lendo `react/utils/api.ts` contra os handlers).
- **Verificação real, duas vezes.** Cada agente rodou sua própria verificação e
  eu re-executei tudo de forma independente:
  - `tsc --noEmit` no `node/`: **exit 0**
  - `tsc --noEmit` no `react/` (TS 3.9, compatível com o react builder): **exit 0**
  - `vitest run`: **41/41 testes passando** (19 do data layer, 22 dos relatórios)
- Os testes confirmaram os comportamentos críticos do domínio: fatiamento
  recursivo recupera 4.500 pedidos completos sem duplicatas mesmo com a API
  fake cortando na página 30; venda de 01h UTC cai no dia anterior em BRT;
  status customizado desconhecido sobrevive ao recorte líquido (filtro por
  exclusão); SKUs P e M do mesmo produto agregam numa linha só da ABC.

### ❌ Deu errado / correções no caminho

- **Cargo-cult no manifest.** Na primeira versão do `manifest.json` incluí
  `credentialType` e `registries: ["smartcheckout"]` copiados de exemplos de
  apps de checkout — não se aplicam a um admin app. Removidos. Lição: manifesto
  enxuto, cada campo precisa de justificativa.
- **Máquina sem Node/npm no PATH.** O `npm install` falhou de cara. Solução:
  node.exe portátil (um embarcado do Playwright em
  `AppData\Local\ms-playwright-go\1.57.0\`, outro baixado do zip oficial) —
  nada foi instalado no sistema. Para rodar localmente:
  `node .\node_modules\vitest\vitest.mjs run` e
  `node .\node_modules\typescript\lib\tsc.js --noEmit` (não há `npx`).
- **npm 12 bloqueia dependência git do `@vtex/api`.** A dep transitiva
  `stats-lite@github:vtex/node-stats-lite#dist` dispara `EALLOWGIT` no npm 12
  (bloqueio de deps git por padrão). Contornado com npm 11.18.0.
- **react-intl 5 declara peer de TypeScript ^4.5**, conflitando com o TS 3.9
  exigido pelo react builder 3.x — `npm install` puro quebra. Resolvido com
  `react/.npmrc` (`legacy-peer-deps=true`), que torna o install reproduzível.
- **Rodei o vitest no diretório errado** na re-verificação (cwd persistiu do
  comando anterior) → `MODULE_NOT_FOUND`. Erro meu, não do projeto; re-rodado
  no `node/` com sucesso.

### 📋 Débitos assumidos para v2

- Rótulos internos de tabela/CSV hardcoded em pt-BR na UI (os IDs de messages
  não cobriam esses textos; extrair para `messages/` na v2).
- `statusMode=custom` existe no backend mas não tem UI (por decisão).
- Sem teste E2E em workspace real — exige conta VTEX (passo do usuário).

### ⚠️ Riscos e limitações assumidos (por design, documentados no README)

- Cap de 3.000 pedidos por query da List Orders → resolvido por fatiamento; o
  caso degenerado (mesmo instante com >3.000 pedidos) é logado e truncado.
- Janela de ~24 meses da API → relatório "novos vs. recorrentes" declara o
  limite no próprio resultado em vez de esconder.
- Nomes de status podem ser customizados por loja → filtro por exclusão, nunca
  allow-list positiva.
- Sem conta VTEX nesta máquina: `vtex link` em workspace real fica como passo do
  usuário (requer login). Tudo o que é verificável localmente (type-check,
  testes da agregação) é verificado aqui.
