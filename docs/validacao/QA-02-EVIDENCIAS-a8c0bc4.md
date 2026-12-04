# Evidências de Validação — QA-02 (`a8c0bc4`)

**Issue:** `#103` (`[P4][QA-02] Validar o candidato e consolidar evidências`)  
**SHA candidato validado:** `a8c0bc4d6db4447924fc7392d02dd80afebe046b`  
**Branch de origem:** `origin/dev` (`docs(roteiro): atualizar roteiro da api-03 e readme com entregas da dev (#156)`)  
**Branch local de registro:** `docs/qa-02-evidencias-a8c0bc4`  
**Data da validação:** `2026-12-04`

---

## 1. Ambiente e versões observadas

| Item | Valor observado |
| :--- | :--- |
| Sistema operacional | `Linux vile-arch 7.3.5-arch1-1 #1 SMP PREEMPT_DYNAMIC Tue, 17 Nov 2026 22:28:33 +0000 x86_64 GNU/Linux` |
| Java (host) | `openjdk version "21.0.13.1" 2026-11-17` (compilação Maven com `--release 17`) |
| Maven Wrapper | `Apache Maven 3.10.1` (`./fhirsus/mvnw`) |
| Node.js (frontend) | `v20.20.2` (`/usr/bin/node`) |
| npm | `12.2.3` |
| Docker | `Docker version 29.10.0, build fdd4b8e5da` |
| Docker Compose | `Docker Compose version 5.8.0` |
| PostgreSQL (stack Compose) | `psql (PostgreSQL) 18.6 (Debian 18.6-1.pgdg12+2)` (`postgres:18.6-bookworm`) |
| Isolamento do ensaio | Projeto Compose exclusivo `qa02-a8c0bc4d` (removido ao final com `docker compose -p qa02-a8c0bc4d down --volumes`) |

> **Nota sobre o PATH do Node.js:** O ambiente padrão continha Node mais recente em diretório de usuário; toda a verificação do frontend (`npm ci` e `npm run check`) foi executada com `PATH="/usr/bin:$PATH"` utilizando `/usr/bin/node` (`v20.20.2`).

---

## 2. O que foi reaproveitado vs. repetido/medido em `a8c0bc4`

| Evidência / Verificação | Classificação | Origem / Detalhes no SHA `a8c0bc4` |
| :--- | :--- | :--- |
| Workflow e check-runs da CI no GitHub | **Repetido / conferido em `a8c0bc4`** | Run `47446984552` (`CI`, `dev`, `push`) e 3 check-runs (`Estrutura do repositório`, `Frontend`, `Backend (fhirsus)`) concluídos com `success`. |
| Suíte completa do backend (`./mvnw -B clean verify`) | **Repetido em `a8c0bc4`** | `563` testes executados em `28` classes (`0` falhas, `0` erros, `0` pulados) em `48,250 s`. |
| Verificação do frontend (`npm ci && CI=true npm run check`) | **Repetido em `a8c0bc4`** | `typecheck`, `lint` (`0` warnings), `vitest run` (`6` arquivos / `115` testes) e `vite build` (`dist/`). |
| Separação dos 8 recursos MVP (motor/validador) vs. recorte HTTP | **Verificado no código de `a8c0bc4`** | Conferência direta em `ConfigValidator`, `ValidacaoCaminhosFhir`, `MapeamentoMvpTest`, `ValidadorFhirTest`, `TestarConversaoControllerTest` e `ClinicalGatewayController`/`ClinicalOrchestratorService`. |
| Stack Docker Compose com PostgreSQL `18.6` novo (`V1`–`V5`, triggers V5, auth, CSRF, fluxo clínico, auditoria de transmissões) | **Repetido em `a8c0bc4`** | Executado no projeto isolado `qa02-a8c0bc4d` com banco/volume limpo, incluindo verificação de `http://127.0.0.1:5173/` (`HTTP 200`). |
| Medição controlada de desempenho (`OBJ03`) com PostgreSQL real + `DB-02` | **Medido agora em `a8c0bc4`** | Aquecimento (`50` reqs a `5 req/s`) + janela medida (`150` reqs em `30 s` a `5 req/s`) em `POST /api/v1/clinical/requests` com `ServiceRequest.fhir`. |
| Inspeção visual interativa da UI em Chromium headless e ciclo completo de versões `v1 -> v2 -> v3 -> v1` | **Reaproveitado de `API-03` no mesmo SHA `a8c0bc4`** | Registrado em `origin/docs/api-03-evidencias-a8c0bc4` (`docs/validacao/API-03-EVIDENCIAS-a8c0bc4.md`), executado sobre o mesmo commit `a8c0bc4d6db4447924fc7392d02dd80afebe046b`. |
| Teste automatizado isolado de falhas `502`/`504` (`FluxoClinicoIntegracaoTest`) | **Repetido dentro da suíte Maven e alinhado com `API-03`** | `6/6` testes aprovados dentro de `./mvnw -B clean verify` (com servidor HTTP de laboratório simulado em H2). |
| Série longa de `OBJ03` (`1 req/s × 600 s` e `5 req/s × 600 s`, `p95 = 47,49 ms`) | **Referência histórica (`c793183` / `6da496d`)** | Mantida apenas como linha de base histórica anterior ao cache (`PR #66`), auditoria síncrona (`PR #144`) e ajustes da `API-01` (`PR #155`). |

---

## 3. Conferência da CI no GitHub (`a8c0bc4`)

Consultas executadas via `gh api repos/VilefilipeDCOMP/ES-FHIR-SUS/commits/a8c0bc4d6db4447924fc7392d02dd80afebe046b/check-runs` e `gh run list -R VilefilipeDCOMP/ES-FHIR-SUS --commit a8c0bc4d6db4447924fc7392d02dd80afebe046b`:

- **Workflow Run:** ID `47446984552`, workflow `CI`, branch `dev`, evento `push`, status `completed`, conclusão `success` (duração `1m23s`).
- **Check Runs (`total_count: 3`):**

| Check Run | Job ID | Status | Conclusão | Início (UTC) | Término (UTC) | Anotações |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| `Estrutura do repositório` | `145438841762` | `completed` | `success` | `2026-12-04T23:28:16Z` | `2026-12-04T23:28:21Z` | `0` |
| `Frontend` | `145438889241` | `completed` | `success` | `2026-12-04T23:28:23Z` | `2026-12-04T23:29:00Z` | `0` |
| `Backend (fhirsus)` | `145438889208` | `completed` | `success` | `2026-12-04T23:28:23Z` | `2026-12-04T23:29:36Z` | `0` |

---

## 4. Reexecução completa no SHA `a8c0bc4`

### 4.1. Backend (`fhirsus/`) — `./mvnw -B clean verify`

- **Comando:** `cd fhirsus && ./mvnw -B clean verify`
- **Resultado:** `BUILD SUCCESS` em `48,250 s` (`71` arquivos de produção compilados, `31` arquivos de teste compilados, alvo `--release 17`).
- **Totais:** **`563` testes executados, `0` falhas, `0` erros, `0` pulados** em **`28` classes de teste**.

#### Separação entre unitários/standalone vs. integração (`@SpringBootTest`) e uso de banco

- **Classes unitárias / Mockito / `MockMvcBuilders.standaloneSetup` (`16` classes, `428` testes, sem contexto Spring/banco):**
  - `RegrasAvancadasTest`: `114` (`0,416 s`)
  - `ConfigValidatorTest`: `87` (`0,254 s`)
  - `MapeamentoMvpTest`: `56` (`0,494 s`)
  - `MotorConversaoAdapterTest`: `31` (`0,107 s`)
  - `ValidadorFhirTest`: `31` (`0,548 s`)
  - `MotorConversaoTest`: `28` (`0,027 s`)
  - `LabClientPropertiesTest`: `17` (`0,091 s`)
  - `GatewayScenariosTestSuiteTest`: `13` (`0,555 s`)
  - `ClinicalOrchestratorServiceTest`: `10` (`0,052 s`)
  - `ConfigParserTest`: `9` (`0,062 s`)
  - `ClinicalGatewayControllerTest`: `9` (`0,291 s`)
  - `LabLegacyClientTest`: `9` (`1,310 s`)
  - `LabMockControllerTest`: `8` (`0,144 s`)
  - `ServiceRequestValidatorTest`: `4` (`0,081 s`)
  - `HealthControllerTest`: `1` (`0,019 s`)
  - `PipelineFiltersInspectionTest`: `1` (`0,005 s`)
- **Classes de integração Spring Boot (`12` classes, `135` testes, todas com H2 em memória):**
  - `TestarConversaoControllerTest`: `36` (`1,017 s`)
  - `ConfigControllerTest`: `26` (`0,353 s`)
  - `ClinicalGatewayIntegrationTest`: `19` (`2,461 s`)
  - `FluxoConfiguracaoClinicaIntegracaoTest`: `10` (`4,594 s`)
  - `SegurancaIntegrationTest`: `10` (`2,093 s`)
  - `ConfigServiceTest`: `9` (`0,950 s`)
  - `GestaoUsuariosIntegrationTest`: `8` (`3,688 s`)
  - `FluxoClinicoIntegracaoTest`: `6` (`2,136 s`)
  - `AuditoriaTransmissaoIntegrationTest`: `5` (`9,379 s`)
  - `FlywayMigrationTest`: `3` (`0,751 s`)
  - `SimulacaoDesabilitadaIntegracaoTest`: `2` (`0,587 s`)
  - `FhirsusApplicationTests`: `1` (`5,695 s`)
- **Uso de H2 vs. Testcontainers/PostgreSQL na suíte Maven:**
  - **Nenhum teste em `./mvnw -B clean verify` usa Testcontainers ou PostgreSQL real.**
  - `11` das `12` classes `@SpringBootTest` usam `fhirsus/src/test/resources/application.properties` (H2 em memória com `spring.jpa.hibernate.ddl-auto=create-drop`, `spring.flyway.enabled=false` e carga de `V2__trava_ativacao_config.sql`).
  - `FlywayMigrationTest` executa em H2 modo PostgreSQL (`jdbc:h2:mem:flyway_migration_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH`), validando `V1`–`V4`, mas **não executa** `classpath:db/protecao/postgresql/V5__proteger_auditoria.sql` porque o placeholder `{vendor}` do Flyway resolve para `h2` durante o teste.

### 4.2. Frontend (`frontend/`) — `npm ci && CI=true npm run check`

- **Comando:** `cd frontend && PATH="/usr/bin:$PATH" npm ci && PATH="/usr/bin:$PATH" CI=true npm run check`
- **Etapas e resultados:**
  - `npm ci`: `306` pacotes adicionados (Node `v20.20.2`, npm `12.2.3`).
  - `typecheck` (`tsc -b --pretty false`): **PASSOU**.
  - `lint` (`eslint . --max-warnings=0`): **PASSOU** (`0` warnings, `0` erros).
  - `test:ci` (`vitest run`): **PASSOU** — `Test Files 6 passed (6)`, `Tests 115 passed (115)` em `19.43s`:
    - `src/__tests__/validarMapeamentoPorSentido.test.ts`: `37` testes (`58 ms`)
    - `src/__tests__/contract.integration.test.ts`: `7` testes (`34 ms`)
    - `src/__tests__/MappingCanvas.test.tsx`: `1` teste (`84 ms`)
    - `src/__tests__/requirements.test.ts`: `21` testes (`248 ms`)
    - `src/__tests__/auth.integration.test.tsx`: `11` testes (`1697 ms`)
    - `src/__tests__/workspace.integration.test.tsx`: `38` testes (`17533 ms`)
  - `build` (`tsc -b && vite build`): **PASSOU** — `68 modules transformed`, `dist/` gerado em `2.09s`.

---

## 5. Separação explícita: 8 recursos do MVP (motor/validador) vs. recorte HTTP

### 5.1. Cobertura dos 8 recursos do MVP no motor, configuração e validador FHIR R4

Os **8 recursos do MVP** (`ServiceRequest`, `Patient`, `Practitioner`, `PractitionerRole`, `Organization`, `DiagnosticReport`, `Observation` e `Specimen`) têm cobertura completa de definição, validação de caminhos FHIR R4, conversão bidirecional e validação estrutural/semântica:

- **Configuração e domínio:** `ConfigValidator.RECURSOS` define exatamente o conjunto dos 8 recursos; `mapeamento-mvp-sintetico.json` e `exemplos-mapeamento-mvp.json` trazem regras e exemplos (`fhir` e `legado`) para todos os 8 nos dois sentidos (`toLegado` e `toFHIR`).
- **Validação de caminhos FHIR R4:** `ValidacaoCaminhosFhir` valida caminhos contra as `StructureDefinition` do HAPI FHIR R4 para qualquer um dos 8 recursos.
- **Testes automatizados que comprovam os 8 recursos:**
  - `MapeamentoMvpTest` (`56` testes): executa conversão bidirecional (`converteExemploSintetico`) para os 8 recursos com validação via `ValidadorFhir` nas saídas `TO_FHIR`, além de testar falhas (`CAMPO_OBRIGATORIO`, `CODIGO_SEM_EQUIVALENCIA`, `VALOR_INVALIDO`) por recurso.
  - `ValidadorFhirTest` (`31` testes): `coberturaEstruturalIncluiTodosOsRecursosDoMvp`, `aceitaTodosOsRecursosValidosDoMvp` (8/8) e `rejeitaTodosOsRecursosInvalidosDoMvp` (8/8 com mutações inválidas específicas).
  - `TestarConversaoControllerTest` (`36` testes): exercita `POST /api/config/testar` para todos os 8 recursos nos sentidos `FHIR_PARA_LEGADO` e `LEGADO_PARA_FHIR`, validando igualdade com `MotorConversao.converter` sem acessar banco ou laboratório.
  - `ConfigValidatorTest` (`87` testes) e frontend (`fhirCatalog.ts`, `workspace.integration.test.tsx`): cobrem os 8 recursos na edição e validação de configurações.

### 5.2. Recorte HTTP clínico exposto pelo Gateway

O endpoint clínico principal **`POST /api/v1/clinical/requests`** (`ClinicalGatewayController` -> `ClinicalOrchestratorService`) opera intencionalmente sobre um **recorte específico do fluxo síncrono laboratorial**:

- **Entrada aceita (`ServiceRequestValidator`):** `ServiceRequest` isolado ou `Bundle` contendo exatamente um `ServiceRequest` (com suporte opcional a `Patient` referenciado no `Bundle` ou em `contained`). Outros tipos de recurso enviados diretamente na entrada (como `Observation` ou `Patient` isolado) são rejeitados com HTTP `422` (`OperationOutcome`).
- **Conversão e orquestração (`ClinicalOrchestratorService`):**
  1. Converte `ServiceRequest` no sentido `TO_LEGADO`;
  2. Despacha o pedido legado para o laboratório (`LabLegacyClient`);
  3. Converte a resposta laboratorial no sentido `TO_FHIR` utilizando apenas os mapeamentos de **`DiagnosticReport`** e **`Observation`**;
  4. Monta e valida via HAPI FHIR R4 (`ValidadorFhir`) um **`Bundle` (`type: "collection"`)** com `DiagnosticReport`, `Observation`(s) e, quando aplicável no fluxo de entrada, o `Patient` e/ou `ServiceRequest` correlacionados.
- **Endpoints administrativos e de configuração adicionais:** `/api/config` (`ativa`, `validar`, `testar`, `versoes`, `versoes/{versao}/reativar`), `/api/auditoria`, `/api/auditoria/transmissoes`, `/api/auth/me`, `/api/usuarios`, `/api/v1/health`, `/actuator/health` e `/mock/lab`. Não há endpoints clínicos dedicados para submissão isolada de `Patient`, `Practitioner`, `PractitionerRole`, `Organization` ou `Specimen`.

---

## 6. Validação em PostgreSQL real (`18.6`) e fluxo afetado (`qa02-a8c0bc4d`)

### 6.1. Subida da stack Docker Compose isolada

- **Projeto Compose:** `qa02-a8c0bc4d` (banco `fhirsus_qa02`, usuário `fhirsus_qa02`, variáveis de senha locais não persistidas).
- **Serviços:**
  - `qa02-a8c0bc4d-db-1` (`postgres:18.6-bookworm`, `healthy`, rede interna `5432/tcp`)
  - `qa02-a8c0bc4d-backend-1` (`qa02-a8c0bc4d-backend`, `healthy`, `0.0.0.0:8080->8080/tcp`)
  - `qa02-a8c0bc4d-frontend-1` (`qa02-a8c0bc4d-frontend`, `Up`, `0.0.0.0:5173->80/tcp`, `GET http://127.0.0.1:5173/` → `200`)

### 6.2. Flyway `V1`–`V5`, contas demo e triggers V5 no PostgreSQL `18.6`

- `SELECT installed_rank, version, description, success FROM flyway_schema_history ORDER BY installed_rank`:
  - `1 | 1 | config e auditoria | t`
  - `2 | 2 | trava ativacao config | t`
  - `3 | 3 | usuarios | t`
  - `4 | 4 | auditoria transmissao | t`
  - `5 | 5 | proteger auditoria | t`
- `SELECT login, papel, ativo FROM usuario ORDER BY login`:
  - `administrador | ADMINISTRADOR | t`
  - `editor | EDITOR | t`
- `pg_trigger` (`NOT tgisinternal` em `auditoria_mapeamento` e `auditoria_transmissao`):
  - `auditoria_mapeamento | proteger_auditoria_mapeamento`
  - `auditoria_transmissao | proteger_auditoria_transmissao`

### 6.3. Endpoints principais, autenticação, fluxo clínico e auditoria de transmissões

- **Saúde:** `GET /api/v1/health` → `200` (`"status":"UP"`, `"recorte":"Gateway-Clinico"`); `GET /actuator/health` → `200` (`db: PostgreSQL / UP`, `livenessState: UP`, `readinessState: UP`).
- **Basic Auth e CSRF:**
  - `GET /api/config/ativa` sem credenciais → `401` (`OperationOutcome`, `code: "login"`).
  - `GET /api/auth/me` (`administrador`) → `200` (`{"usuario":"administrador","papel":"ADMINISTRADOR"}`) com header `X-XSRF-TOKEN` e cookie `XSRF-TOKEN` presentes (valores omitidos).
  - `POST /api/config` sem `X-XSRF-TOKEN` → `403` (`OperationOutcome`, `code: "forbidden"`).
  - `POST /api/config` com `X-XSRF-TOKEN` (`mapeamento-mvp-sintetico.json`) → `201` (`versao: 1`, `ativa: true`, `validada: true`).
  - `GET /api/auditoria` (`editor`) → `403` (`OperationOutcome`, `code: "forbidden"`).
- **Fluxo clínico (`POST /api/v1/clinical/requests`):**
  - `ServiceRequest.fhir` (`2345-7`) → `200`, `Bundle` `type: "collection"` contendo `DiagnosticReport` e `Observation`, `X-Correlation-Id: 7c86114d-1f23-4f4b-b4f2-1779bace2e42`.
  - `{}` → `400` (`OperationOutcome`, `code: "structure"`, `expression: ["payload"]`).
  - `ServiceRequest` com código `9999-9` → `422` (`OperationOutcome`, `code: "not-supported"`, `CODIGO_SEM_EQUIVALENCIA`).
  - `Content-Type: text/plain` → `415` (`OperationOutcome`, `code: "not-supported"`, `expression: ["request.headers"]`).
- **Auditoria de transmissões (`/api/auditoria/transmissoes`):**
  - `GET /api/auditoria/transmissoes?page=0&size=10` (`administrador`) → `200`, `page.totalElements: 3` correspondendo aos 3 pedidos que alcançaram o handler clínico (`7c86114d-...` `200` `versaoConfiguracao: 1`; `f6250e8a-...` `400` `VALIDACAO_ENTRADA`; `65ede5a0-...` `422` `CONVERSAO_ENTRADA`), sem expor payload clínico ou credenciais. (`415` é rejeitado antes do interceptor pelo tratamento de mídia não suportada.)
  - `GET /api/auditoria/transmissoes` (`editor`) → `403` (`OperationOutcome`, `code: "forbidden"`).
  - Ao final da bateria `OBJ03`, consulta direta à tabela `auditoria_transmissao` no PostgreSQL confirmou **`203` registros persistidos** (`201` com `status_http = 200`, `1` com `400`, `1` com `422`), comprovando gravação síncrona real por requisição clínica.
- **Referência complementar no mesmo SHA `a8c0bc4` (`API-03`):** `origin/docs/api-03-evidencias-a8c0bc4` (`docs/validacao/API-03-EVIDENCIAS-a8c0bc4.md`) validou adicionalmente o ciclo completo `v1 -> v2 -> v3 -> reativar v1` sem criar `v4` e a inspeção interativa em Chromium headless da UI para `administrador` e `editor`.

---

## 7. Reavaliação de `OBJ03` (`c793183` → `a8c0bc4`)

### 7.1. Mudanças entre `c793183` e `a8c0bc4` no caminho crítico clínico

`git diff --stat c793183..a8c0bc4` mostra **`148` arquivos alterados (`+15524 / -1940`)**. As principais alterações que afetam o caminho crítico de `POST /api/v1/clinical/requests` são:

1. **Cache de configuração ativa e regras/expressões compiladas (`PR #66` / `c9249e1` e `PR #130` / `c19cd37`):** `ConfigService.ativaVersionada()` mantém `AtomicReference<ModeloAtivoEmCache>` para evitar reparsear o JSON quando `(id, versao)` não mudou, e `AvaliadorJsonata` / `MotorConversao` reutilizam expressões compiladas.
2. **Auditoria síncrona de transmissões (`DB-02` / `PR #144` / `7a38642`):** `AuditoriaTransmissaoWeb` + `TentativaTransmissao` executam duas gravações síncronas em PostgreSQL por requisição clínica bem-sucedida (`EventoTransmissao` antes do despacho ao laboratório e conclusão do desfecho antes da resposta `200`).
3. **Alinhamento de erros clínicos, auditoria e mídia `415` (`API-01` / `PR #155` / `bf24335`, além de `PR #114`, `PR #120`, `PR #124`, `PR #126`):** refinamento de tratamento de erros, preservação de `value[x]` e normalização de resposta do laboratório.
4. **Autenticação e segurança (`PR #92` / `f6aeb34`, `PR #141` / `40f72dd`):** `SecurityConfig` mantém `POST /api/v1/clinical/requests` liberada (`permitAll`), passando pela cadeia de filtros do Spring Security.

### 7.2. Medição controlada de `OBJ03` em `a8c0bc4` (PostgreSQL `18.6` + Compose limpo)

- **Alvo:** `POST http://127.0.0.1:8080/api/v1/clinical/requests` (`Content-Type: application/fhir+json`) com o payload `ServiceRequest.fhir` de `exemplos-mapeamento-mvp.json` e `mapeamento-mvp-sintetico.json` ativo (`v1`), após aquecimento de `50` requisições (`10 s` a `5 req/s`).
- **Janela medida (`obj03-5rps-150`):** `5 req/s` durante `30 s` (`150` requisições), com validação HAPI FHIR R4, cache de configuração ativa, laboratório mock interno e auditoria síncrona em PostgreSQL `18.6`.

| Execução / Amostra | Taxa-alvo | Requisições | `min` | `p50` | `média` | `p95` | `p99` | `max` | Vazão | Erros (`HTTP != 200` / Bundle inválido) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Histórico `c793183`** *(referência pré-DB-02/auth)* | `5 req/s` | `3000` (`600 s`) | — | — | — | `47,49 ms` | — | — | `5,000 req/s` | `0/3000 (0,000%)` |
| **Aquecimento `a8c0bc4`** *(Compose + PG 18.6)* | `5 req/s` | `50` (`10 s`) | `43,92 ms` | `52,57 ms` | `55,42 ms` | `75,85 ms` | `85,13 ms` | `85,13 ms` | `5,000 req/s` | `0/50 (0,000%)` |
| **Medição `a8c0bc4`** *(Compose + PG 18.6)* | `5 req/s` | `150` (`30 s`) | **`40,28 ms`** | **`46,11 ms`** | **`48,07 ms`** | **`56,40 ms`** | **`81,06 ms`** | **`149,76 ms`** | **`5,000 req/s`** | **`0/150 (0,000%)`** |

- **Atraso máximo de agendamento do gerador de carga na janela medida:** `0,60 ms` (`janela_com_drenagem = 30,0 s`).
- **Parecer sobre `OBJ03`:** A meta do `OBJ03` (`p95 <= 2000 ms` e taxa de falhas não induzidas `< 1%`) foi atendida com folga no candidato `a8c0bc4` (`p95 = 56,40 ms`, ~`2,8%` do teto de `2000 ms`; `0,000%` de erros `HTTP != 200`). O histórico `47,49 ms` de `c793183` permanece apenas como referência anterior às alterações; os `56,40 ms` medidos agora refletem o código atual com PostgreSQL `18.6` real, cache ativo (`PR #66`/`#130`) e auditoria síncrona (`DB-02`).

---

## 8. Débitos e pendências conhecidos

1. **Reprodução independente (`API-03`) ainda pendente:** Conforme `docs/validacao/ROTEIRO.md` e `docs/validacao/API-03-EVIDENCIAS-a8c0bc4.md`, falta outro integrante da equipe reproduzir o roteiro completo no SHA `a8c0bc4d6db4447924fc7392d02dd80afebe046b`.
2. **`OBJ02` não medido formalmente:** A meta de redução de pelo menos `20%` no esforço/tempo de adaptação (em horas) não possui medição cronometrada comparativa entre participantes no projeto; há apenas comprovação funcional da adaptação via configuração sem alterar código-fonte e o protocolo experimental proposto em `evidencia-cenarios-criticos-obj02-obj03.md`.
3. **Item `Auditoria` visível na UI para `EDITOR` (`#95` / `#84`):** Em `frontend/src/components/layout/AppShell.tsx`, o botão de navegação `Auditoria` segue visível quando autenticado como `EDITOR` (ao contrário de `Contas`, oculto para não administradores). Ao clicar, o backend bloqueia corretamente com HTTP `403` e a UI exibe a mensagem de acesso negado.
4. **Suíte automatizada Maven (`./mvnw clean verify`) restrita a H2:** Nenhum teste de `./mvnw clean verify` usa Testcontainers ou PostgreSQL real; a execução de `db/protecao/postgresql/V5__proteger_auditoria.sql` depende da validação em banco PostgreSQL real (coberta aqui via Docker Compose `qa02-a8c0bc4d`).
5. **Escopo temporal da reavaliação de `OBJ03` em `a8c0bc4`:** A medição em `a8c0bc4` cobriu `150` requisições (`30 s` a `5 req/s`) após aquecimento de `50` requisições; suficiente para verificar ausência de regressão pós-`c793183` com `DB-02` ativo, porém mais curta que a bateria histórica de `10 minutos` (`3.000` requisições).
6. **Limpeza do ambiente:** Stack `qa02-a8c0bc4d` encerrada ao término da validação com `docker compose -p qa02-a8c0bc4d down --volumes`. Nenhuma senha, cookie ou token foi registrado neste documento.
