# Diário de bordo — o que deu certo e o que deu errado

Registro honesto do desenvolvimento do app. Atualizado a cada etapa relevante.

## 2026-07-21 — Refactor: core agnóstico + PlatformAdapter

Decisão de produto: preparar o terreno para (a) rodar como serviço standalone e
(b) eventualmente atender outras plataformas, sem quebrar o app VTEX IO atual.

### Restrições que guiaram o desenho

- **O contrato HTTP das rotas não mudou** — `react/` ficou intocado e o app IO
  continua funcionando. Blast radius contido de propósito.
- **`core/` mora dentro de `node/`, não na raiz.** O builder node da VTEX
  processa a própria pasta; um import para `../core` provavelmente sairia do
  escopo do build. Como não dá pra validar isso sem `vtex link`, escolhi o
  caminho que não arrisca o app. A fronteira é lógica (zero imports de
  plataforma no core), não física.

### ✅ Deu certo

- **Verificação final: `tsc --noEmit` limpo e 106 testes verdes** (38 do
  contrato do core, 29 dos relatórios portados, 39 do adapter VTEX).
- **A prova mais forte veio do demo**: rodando o pipeline completo (cru VTEX →
  mapper → core), os números saíram **idênticos** aos de antes do refactor —
  R$ 950 de faturamento, ABC fechando 80/95/100, recompra 50%, desconto R$ 130.
  Comportamento preservado, não só compilando.
- **A fronteira de fato segura**: o demo agora mostra um pedido com status
  customizado (`aguardando-conferencia-fiscal`) virando `paid` no mapper — a
  regra de exclusão sobrevive à canonicalização.
- Paralelizar em dois subagents com o contrato do core escrito **antes**
  funcionou de novo: zero conflito de arquivo, e ambos entregaram verdes.

### ❌ Deu errado / achados no caminho

- **Cometi o erro que eu mesmo tinha documentado**: importei tipos sem o
  modificador `type` em `core/scope.ts` e `core/adapter.ts`, e quebrou em
  runtime sob type stripping. Pego pelos testes que escrevi para o próprio
  contrato.
- **O resolve hook não cobria imports de diretório.** `./core` (que significa
  `./core/index.ts`) estourava `ERR_MODULE_NOT_FOUND`. O `tsc` passou (resolve
  nativamente) e os testes também (importam arquivos específicos) — **só o demo
  pegou**. Vale como lição: teste verde não substitui rodar a coisa. Hook
  ajustado para tentar `.ts` e depois `/index.ts`.
- **Parameter properties do TypeScript quebram sob type stripping.**
  `constructor(private readonly http: HttpClient)` estoura
  `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` — o modo strip-only não gera as
  atribuições implícitas. Usar campo explícito + atribuição no construtor.
- Passar um **diretório** como argumento do `--test` faz o Node tentar importá-lo
  como módulo (`ERR_UNSUPPORTED_DIR_IMPORT`). Só `--test` sem argumento faz
  auto-descoberta.

### ⚠️ Mudanças de comportamento assumidas (não são regressões)

- **Seller passou de N-para-1.** O legado iterava `sellerNames[]` e creditava o
  faturamento **inteiro** do pedido a cada seller — dupla contagem em pedido
  marketplace. O canônico tem um `sellerName`. Ambos são aproximações; o certo
  seria atribuição por item. Fica registrado como limitação conhecida.
- **Desconto de 1 centavo agora conta.** O legado usava `> 0.01` como guarda
  contra ruído de float; somando inteiros, o ruído não existe mais.
- **Precisão**: somar em inteiro e converter no fim pode diferir do legado no
  último centavo em conjuntos com dízima. O valor novo é o correto.
- `statusMode=custom` foi removido da API: o recorte agora é canônico e vale
  igual para qualquer adapter. A UI já não expunha essa opção.

## 2026-07-21 — Correção de nomenclatura + CLI instalada

### ✅ Deu certo

- **"VTEX Toolbelt" foi renomeada para "VTEX IO CLI"** (apontado pelo usuário).
  Corrigido no README e aqui. A própria URL da doc que já linkávamos
  (`.../vtex-io-documentation-vtex-io-cli-install`) confirma a renomeação — o
  link estava certo, só o nome exibido estava desatualizado.
- **CLI instalada na máquina**: `vtex/4.4.0 win32-x64 node-v20.16.0`, em
  `C:\Program Files\vtex\bin\vtex.cmd` (instalador standalone, traz Node 20
  embutido). Verificado rodando `--version`.

### ⚠️ Pendências para o `vtex link`

- `vtex whoami` responde "Log in by running vtex login" — **sem login ainda**.
  Autenticação é interativa e envolve credenciais: passo exclusivo do usuário.
- `manifest.json` segue com o vendor placeholder `yourvtexaccount`. Assim que
  houver login, dá pra ler a conta via `vtex whoami` e preencher sem chutar.
- Nota de ambiente: os shells da sessão pegaram o PATH antes da instalação e não
  enxergam `vtex`; por isso as chamadas usam o caminho completo. Em terminal
  novo do usuário, `vtex` funciona direto.

## 2026-07-21 — "Dá pra rodar?" — demo executável do motor

Pergunta do usuário: dá pra rodar a aplicação?

### Resposta verificada

- **App completo: não roda fora da VTEX** — por design da plataforma. Confirmado
  contra `which vtex/node/npm` (nada instalado no PATH do sistema) e contra a
  referência da skill: builder IO não tem servidor local; o `vtex link` sobe o
  código para um workspace na nuvem que injeta auth/roteamento/Orders API. Sem
  a VTEX IO CLI e sem login (passos que só o usuário faz), não há como levantar
  o admin app nem a UI.
- **Motor de relatórios: roda sem VTEX** — e provei rodando. Criei `node/demo.ts`
  que alimenta o pipeline real (`filterByStatusMode` -> os 4 relatórios) com
  pedidos sintéticos e imprime a saída. Rodado com o Node embarcado:
  faturamento R$ 950 (recorte líquido remove o cancelado e o pendente), curva
  ABC fechando em 100% com camiseta P+M somadas por productId, recompra 50%,
  desconto total R$ 130 (= R$ 1.130 bruta − R$ 1.000 líquida). Números conferidos
  à mão, todos batem.
- Virou `npm run demo` (adicionado ao package.json), documentado no README.
  Para um repo de vitrine, é o "veja funcionando em um comando, sem conta VTEX".
- `tsc --noEmit` segue limpo com `demo.ts` incluído.

## 2026-07-21 — Migração dos testes para o runner nativo do Node

Pedido: reescrever os testes de lógica pura (data layer + 4 relatórios) usando
o **test runner nativo do Node** (`node:test`), com mock da Orders API para
rodar sem VTEX.

### ✅ Deu certo

- **41/41 testes verdes no `node --test`** (verificado, exit 0), cobrindo os
  casos-limite pedidos: período com >3.000 pedidos (dataset de 4.500 recuperado
  inteiro via fatiamento recursivo, mesmo com o mock cortando na página 30),
  mix de status cancelado/pendente (recorte líquido remove os dois e preserva
  status customizado desconhecido) e virada de dia no fuso de Brasília (venda de
  01h UTC caindo no dia anterior).
- **Zero dependência de teste.** A migração eliminou o vitest (313 pacotes) e,
  com ele, toda a fricção de `npm install` documentada abaixo na sessão inicial
  (bloqueio de dep git no npm 12, conflito de peer do react-intl). A lógica de
  agregação não importa nada além de módulos internos, então `npm test` agora
  roda sem `npm install` nenhum.
- **Mock da Orders API preservado e melhorado.** `FakeListOrdersClient` parseia
  `f_creationDate`/`page`/`per_page` e replica o teto de 30 páginas da API real;
  `FakeGetOrderClient` conta chamadas em voo para provar que a concorrência do
  enriquecimento respeita o limite.

### ❌ Deu errado / correções no caminho (todas por resultado real de tool)

- **Imports de tipo quebram sob type stripping do Node.** `import { HttpClient }`
  (uma interface) vira import de runtime porque o Node não faz análise
  cross-file para saber que é tipo — e o módulo não exporta nada com esse nome
  (tipos são apagados). Erro real: *"does not provide an export named
  'HttpClient'"*. Afetava os testes **e** o próprio `reports.ts` (importava
  `OrderSummary` como valor). Corrigido com o modificador `import { type X }`
  (TS padrão, seguro para o build da VTEX). De quebra, removi um import morto de
  `STATUS_PRESETS` em `reports.ts` (verifiquei com grep que era não-usado).
- **Imports sem extensão não resolvem no runner nativo.** Os fontes usam
  `from './ordersDataLayer'` (estilo bundler, para o builder da VTEX), mas o
  resolvedor ESM do Node exige extensão. Provei o problema num sandbox antes de
  mexer no repo. **Não** adicionei `.ts` aos imports dos fontes — isso quebraria
  o build da VTEX (emite JS; exige `allowImportingTsExtensions`). Solução: um
  resolve hook nativo (`ts-resolve.mjs`, só `node:module`) que tenta `.ts` no
  fallback. Zero dependência externa.
- **`test-setup.mjs` foi executado como suíte de teste.** O runner nativo
  auto-descobre arquivos que casam com `test-*`. Renomeado para `register-ts.mjs`.
- **Lockfile do node ficou obsoleto** ao remover o vitest (referenciava 34
  entradas dele) — `npm ci` falharia. Removido do tracking (regenerável;
  os testes não precisam mais de lock nenhum).

### ⚠️ Nota de ambiente honesta

- O warning "Reparsing as ES module" aparece porque o Node carrega os `.ts`
  (contexto CommonJS do builder) como ESM. É cosmético e não afeta runtime; não
  suprimi para não esconder outros warnings. Some quando/se o app adotar ESM.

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
