# Evidências de Validação — QA-02 (`f31c653`)

**Issue:** `#103` (`[P4][QA-02] Validar o candidato e consolidar evidências`)  
**SHA candidato validado:** `f31c65345e6d8860028f7810b80f94c92a1ae555`  
**Branch de origem:** `origin/dev` (`fix(frontend): validar mapeamentos de saida FHIR R4 (#163)`)  
**Branch local de registro:** `docs/qa-02-evidencias-f31c653`  
**Data da validação:** `2026-12-04`

---

## 1. Ambiente e versões observadas

| Item | Valor observado |
| :--- | :--- |
| Sistema operacional | `Linux 7.3.5-arch1-1 #1 SMP PREEMPT_DYNAMIC Tue, 17 Nov 2026 22:28:33 +0000 x86_64 GNU/Linux` |
| Java (host) | `openjdk version "21.0.13.1" 2026-11-17` (compilação Maven com `--release 17`) |
| Maven Wrapper | `Apache Maven 3.10.1` (`./fhirsus/mvnw`) |
| Node.js (frontend) | `v20.20.2` (`/usr/bin/node`) |
| npm | `12.2.3` |
| Docker | `Docker version 29.10.0, build fdd4b8e5da` |
| Docker Compose | `Docker Compose version 5.8.0` |
| PostgreSQL (stack Compose) | `psql (PostgreSQL) 18.6 (Debian 18.6-1.pgdg12+2)` (`postgres:18.6-bookworm`) |
| Isolamento do ensaio | Projeto Compose exclusivo `qa02-f31c653d` (removido ao final com `docker compose -p qa02-f31c653d down --volumes`) |

> **Nota sobre o PATH do Node.js:** Toda a verificação do frontend (`npm ci` e `npm run check`) foi executada com `PATH="/usr/bin:$PATH"` utilizando `/usr/bin/node` (`v20.20.2`).

---

## 2. O que foi reaproveitado vs. repetido/medido em `f31c653`

Entre `a8c0bc4` e `f31c653`, `git diff --stat a8c0bc4..f31c653` registrou `14` arquivos alterados (`+1750 / -71`), concentrados no frontend (`PR #162` e `PR #163`), na licença da raiz (`PR #159`), na reconciliação de ancestralidade (`PR #161`) e nos documentos anteriores de validação (`PR #157` e `PR #158`), sem alterações em `fhirsus/`. Ainda assim, toda a verificação automatizada, a subida em PostgreSQL real e a medição controlada de `OBJ03` foram reexecutadas integralmente sobre `f31c65345e6d8860028f7810b80f94c92a1ae555`:

| Evidência / Verificação | Classificação | Origem / Detalhes no SHA `f31c653` |
| :--- | :--- | :--- |
| Workflows e check-runs da CI no GitHub | **Repetido / conferido em `f31c653`** | Runs `47464766633` (`CI`, `dev`, `push`) e `47464769900` (`CI`, `dev`, `pull_request` `#160`), com os 3 check-runs (`Estrutura do repositório`, `Frontend`, `Backend (fhirsus)`) em `success`. |
| Suíte completa do backend (`./mvnw -B clean verify`) | **Repetido em `f31c653`** | `563` testes executados em `28` classes (`0` falhas, `0` erros, `0` pulados) em `47,818 s`. |
| Verificação do frontend (`npm ci && CI=true npm run check`) | **Repetido em `f31c653`** | `typecheck`, `lint` (`0` warnings), `vitest run` (`6` arquivos / `144` testes, ampliado pelos `PR #162` e `PR #163`) e `vite build` (`dist/`). |
| Separação dos 8 recursos MVP (motor/validador) vs. recorte HTTP | **Verificado no código de `f31c653`** | Conferência direta em `ConfigValidator`, `ValidacaoCaminhosFhir`, `MapeamentoMvpTest`, `ValidadorFhirTest`, `TestarConversaoControllerTest` e `ClinicalGatewayController`/`ClinicalOrchestratorService`. |
| Stack Docker Compose com PostgreSQL `18.6` novo (`V1`–`V5`, triggers V5, auth, CSRF, fluxo clínico, auditoria de transmissões) | **Repetido em `f31c653`** | Executado no projeto isolado `qa02-f31c653d` com banco/volume limpo, incluindo `http://127.0.0.1:5173/` (`HTTP 200`). |
| Medição controlada de desempenho (`OBJ03`) com PostgreSQL real + `DB-02` | **Medido agora em `f31c653`** | Aquecimento (`50` reqs a `5 req/s`) + janela medida (`150` reqs em `29,842 s` a `5,026 req/s`) em `POST /api/v1/clinical/requests` com `ServiceRequest.fhir`. |
| Execução original da `API-03` em `f31c653` (ciclo `v1 -> v2 -> v3 -> v1` e Chromium headless) | **Concluída e reaproveitada de `API-03` no mesmo SHA `f31c653`** | Registrada em `origin/docs/api-03-evidencias-f31c653:docs/validacao/API-03-EVIDENCIAS-f31c653.md` (`qa02`/`api03-f31c653d`, todos os cenários técnicos `PASSOU`). |
| Reprodução independente da `API-03` em `f31c653` | **Concluída em `f31c653`** | Registrada em `origin/docs/roteiro-validacao-auth-v3:docs/validacao/API-03-REPRODUCAO-f31c653.md` (Windows 11 + PostgreSQL 18.6 local + Edge headless/Playwright, matriz inteira `PASSOU`). |
| Teste automatizado isolado de falhas `502`/`504` (`FluxoClinicoIntegracaoTest`) | **Repetido dentro da suíte Maven e alinhado com `API-03`** | `6/6` testes aprovados dentro de `./mvnw -B clean verify` (com servidor HTTP de laboratório simulado em H2). |
| Série longa de `OBJ03` (`5 req/s × 600 s`, `p95 = 47,49 ms`) | **Referência histórica (`c793183`)** | Mantida apenas como linha de base histórica anterior ao cache (`PR #66`/`#130`), auditoria síncrona (`PR #144`) e ajustes pós-`c793183`. |

---

## 3. Conferência da CI no GitHub (`f31c653`)

Consultas executadas via `gh run list -R VilefilipeDCOMP/ES-FHIR-SUS --commit f31c65345e6d8860028f7810b80f94c92a1ae555` e `gh api repos/VilefilipeDCOMP/ES-FHIR-SUS/commits/f31c65345e6d8860028f7810b80f94c92a1ae555/check-runs`:

- **Workflow Run `47464766633` (`CI`, `dev`, evento `push`, `fix(frontend): validar mapeamentos de saida FHIR R4 (#163)`):** `completed`, conclusão `success` (`2026-12-05T01:59:26Z` a `2026-12-05T02:00:41Z`, duração `1m15s`).
- **Workflow Run `47464769900` (`CI`, `dev`, evento `pull_request`, PR `#160` `release: v2.0.0 - entrega p4 do fhir sus+`):** `completed`, conclusão `success` (`2026-12-05T01:59:28Z` a `2026-12-05T02:00:52Z`, duração `1m24s`).
- **Registro adicional no commit (`pull_request_target`):** Run `47464769813` (`Validar fluxo de branches`, evento `pull_request_target`, branch `dev`) terminou com `startup_failure` em `2026-12-05T01:59:28Z` sem gerar check-runs de código.
- **Check Runs (`total_count: 6`, todos `completed` / `success` com `0` anotações):**

| Check Run | Workflow Run | Job ID | Status | Conclusão | Início (UTC) | Término (UTC) | Anotações |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `Estrutura do repositório` | `47464766633` (`push`) | `145498730572` | `completed` | `success` | `2026-12-05T01:59:28Z` | `2026-12-05T01:59:32Z` | `0` |
| `Frontend` | `47464766633` (`push`) | `145498761561` | `completed` | `success` | `2026-12-05T01:59:34Z` | `2026-12-05T02:00:18Z` | `0` |
| `Backend (fhirsus)` | `47464766633` (`push`) | `145498761607` | `completed` | `success` | `2026-12-05T01:59:34Z` | `2026-12-05T02:00:40Z` | `0` |
| `Estrutura do repositório` | `47464769900` (`pull_request`) | `145498742202` | `completed` | `success` | `2026-12-05T01:59:30Z` | `2026-12-05T01:59:40Z` | `0` |
| `Frontend` | `47464769900` (`pull_request`) | `145498805427` | `completed` | `success` | `2026-12-05T01:59:42Z` | `2026-12-05T02:00:15Z` | `0` |
| `Backend (fhirsus)` | `47464769900` (`pull_request`) | `145498805343` | `completed` | `success` | `2026-12-05T01:59:42Z` | `2026-12-05T02:00:51Z` | `0` |

---

## 4. Reexecução completa no SHA `f31c653`

### 4.1. Backend (`fhirsus/`) — `./mvnw -B clean verify`

- **Comando:** `cd fhirsus && ./mvnw -B clean verify`
- **Resultado:** `BUILD SUCCESS` em `47,818 s` (`71` arquivos de produção compilados, `31` arquivos de teste compilados, alvo `--release 17`).
- **Totais:** **`563` testes executados, `0` falhas, `0` erros, `0` pulados** em **`28` classes de teste**.

#### Separação entre unitários/standalone vs. integração (`@SpringBootTest`) e uso de banco

- **Classes unitárias / Mockito / `MockMvcBuilders.standaloneSetup` (`16` classes, `428` testes, sem contexto Spring/banco):**
  - `RegrasAvancadasTest`: `114` (`0,415 s`)
  - `ConfigValidatorTest`: `87` (`0,266 s`)
  - `MapeamentoMvpTest`: `56` (`0,468 s`)
  - `MotorConversaoAdapterTest`: `31` (`0,100 s`)
  - `ValidadorFhirTest`: `31` (`0,562 s`)
  - `MotorConversaoTest`: `28` (`0,037 s`)
  - `LabClientPropertiesTest`: `17` (`0,100 s`)
  - `GatewayScenariosTestSuiteTest`: `13` (`0,553 s`)
  - `ClinicalOrchestratorServiceTest`: `10` (`0,099 s`)
  - `LabLegacyClientTest`: `9` (`1,347 s`)
  - `ClinicalGatewayControllerTest`: `9` (`0,329 s`)
  - `ConfigParserTest`: `9` (`0,052 s`)
  - `LabMockControllerTest`: `8` (`0,156 s`)
  - `ServiceRequestValidatorTest`: `4` (`0,078 s`)
  - `HealthControllerTest`: `1` (`0,018 s`)
  - `PipelineFiltersInspectionTest`: `1` (`0,004 s`)
- **Classes de integração Spring Boot (`12` classes, `135` testes, todas com H2 em memória):**
  - `TestarConversaoControllerTest`: `36` (`1,198 s`)
  - `ConfigControllerTest`: `26` (`0,369 s`)
  - `ClinicalGatewayIntegrationTest`: `19` (`2,492 s`)
  - `FluxoConfiguracaoClinicaIntegracaoTest`: `10` (`4,469 s`)
  - `SegurancaIntegrationTest`: `10` (`2,115 s`)
  - `ConfigServiceTest`: `9` (`1,122 s`)
  - `GestaoUsuariosIntegrationTest`: `8` (`3,658 s`)
  - `FluxoClinicoIntegracaoTest`: `6` (`2,041 s`)
  - `AuditoriaTransmissaoIntegrationTest`: `5` (`8,868 s`)
  - `FlywayMigrationTest`: `3` (`0,972 s`)
  - `SimulacaoDesabilitadaIntegracaoTest`: `2` (`0,739 s`)
  - `FhirsusApplicationTests`: `1` (`6,148 s`)
- **Uso de H2 vs. Testcontainers/PostgreSQL na suíte Maven:**
  - **Nenhum teste em `./mvnw -B clean verify` usa Testcontainers ou PostgreSQL real.**
  - `11` das `12` classes `@SpringBootTest` usam `fhirsus/src/test/resources/application.properties` (H2 em memória com `spring.jpa.hibernate.ddl-auto=create-drop`, `spring.flyway.enabled=false` e carga de `V2__trava_ativacao_config.sql`).
  - `FlywayMigrationTest` executa em H2 modo PostgreSQL (`jdbc:h2:mem:flyway_migration_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH`), validando `V1`–`V4`, mas **não executa** `classpath:db/protecao/postgresql/V5__proteger_auditoria.sql` porque o customizer carrega apenas `classpath:db/migration/*`.

### 4.2. Frontend (`frontend/`) — `npm ci && CI=true npm run check`

- **Comando:** `cd frontend && PATH="/usr/bin:$PATH" npm ci && PATH="/usr/bin:$PATH" CI=true npm run check`
- **Etapas e resultados:**
  - `npm ci`: `306` pacotes adicionados (`313` auditados em `4s`; Node `v20.20.2`, npm `12.2.3`).
  - `typecheck` (`tsc -b --pretty false`): **PASSOU**.
  - `lint` (`eslint . --max-warnings=0`): **PASSOU** (`0` warnings, `0` erros).
  - `test:ci` (`vitest run`): **PASSOU** — `Test Files 6 passed (6)`, `Tests 144 passed (144)` em `23.61s`:
    - `src/__tests__/validarMapeamentoPorSentido.test.ts`: `37` testes (`87 ms`)
    - `src/__tests__/contract.integration.test.ts`: `7` testes (`35 ms`)
    - `src/__tests__/MappingCanvas.test.tsx`: `1` teste (`77 ms`)
    - `src/__tests__/requirements.test.ts`: `43` testes (`304 ms`)
    - `src/__tests__/auth.integration.test.tsx`: `11` testes (`1641 ms`)
    - `src/__tests__/workspace.integration.test.tsx`: `45` testes (`21598 ms`)
  - `build` (`tsc -b && vite build`): **PASSOU** — `68 modules transformed`, `dist/` gerado em `2.07s` (`dist/assets/index-D1Z3pT9t.js 602.45 kB`, aviso padrão de chunk > 500 kB do Vite).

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
  - `ConfigValidatorTest` (`87` testes) e frontend (`fhirCatalog.ts`, `mappingValidation.ts`, `requirements.test.ts` e `workspace.integration.test.tsx`): cobrem os 8 recursos na edição e validação de configurações nos dois sentidos.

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

## 6. Validação em PostgreSQL real (`18.6`) e `API-03` (`qa02-f31c653d`)

### 6.1. Subida da stack Docker Compose isolada

- **Projeto Compose:** `qa02-f31c653d` (banco `fhirsus_qa02`, usuário `fhirsus_qa02`, credenciais locais efêmeras não persistidas).
- **Serviços (`docker compose -p qa02-f31c653d ps`):**
  - `qa02-f31c653d-db-1` (`postgres:18.6-bookworm`, `healthy`, rede interna `5432/tcp`)
  - `qa02-f31c653d-backend-1` (`qa02-f31c653d-backend`, `healthy`, `0.0.0.0:8080->8080/tcp`)
  - `qa02-f31c653d-frontend-1` (`qa02-f31c653d-frontend`, `Up`, `0.0.0.0:5173->80/tcp`, `GET http://127.0.0.1:5173/` → `200`)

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
  - `GET /api/auth/me` (`administrador`) → `200` (`{"usuario":"administrador","papel":"ADMINISTRADOR"}`) com cookie `XSRF-TOKEN` e header `X-XSRF-TOKEN` presentes (valores omitidos).
  - `POST /api/config` sem `X-XSRF-TOKEN` → `403` (`OperationOutcome`, `code: "forbidden"`).
  - `POST /api/config` com `X-XSRF-TOKEN` (`mapeamento-mvp-sintetico.json`) → `201` (`versao: 1`, `ativa: true`, `validada: true`).
  - `GET /api/auditoria` (`editor`) → `403` (`OperationOutcome`, `code: "forbidden"`).
- **Fluxo clínico (`POST /api/v1/clinical/requests`):**
  - `ServiceRequest.fhir` (`2345-7`) → `200`, `Bundle` `type: "collection"` contendo `DiagnosticReport` e `Observation`, `X-Correlation-Id: 1dd5611d-cca0-40d4-8ad1-207a49edc3ae`.
  - `{}` → `400` (`OperationOutcome`, `code: "structure"`, `expression: ["payload"]`, `X-Correlation-Id: 63d8227e-ddbe-4ed6-a575-d572d7d9b833`).
  - `ServiceRequest` com código `9999-9` → `422` (`OperationOutcome`, `code: "not-supported"`, `CODIGO_SEM_EQUIVALENCIA`, `X-Correlation-Id: 1b4d5316-97b6-48a7-bb4c-64bcc62711b6`).
  - `Content-Type: text/plain` → `415` (`OperationOutcome`, `code: "not-supported"`, `expression: ["request.headers"]`).
- **Auditoria de transmissões (`/api/auditoria/transmissoes`):**
  - `GET /api/auditoria/transmissoes?page=0&size=10` (`administrador`) → `200`, `page.totalElements: 3` correspondendo aos 3 pedidos que alcançaram o handler clínico (`1dd5611d-...` `200` `versaoConfiguracao: 1`; `63d8227e-...` `400` `VALIDACAO_ENTRADA`; `1b4d5316-...` `422` `CONVERSAO_ENTRADA`), sem expor payload clínico ou credenciais (`415` é rejeitado antes do interceptor pelo tratamento de mídia não suportada).
  - `GET /api/auditoria/transmissoes` (`editor`) → `403` (`OperationOutcome`, `code: "forbidden"`).
  - Ao final da bateria `OBJ03`, consulta direta à tabela `auditoria_transmissao` no PostgreSQL confirmou **`203` registros persistidos** (`201` com `status_http = 200`, `1` com `400`, `1` com `422`), comprovando gravação síncrona real por requisição clínica.

### 6.4. Estado da `API-03` e sua reprodução independente em `f31c653` (**CONCLUÍDAS**)

Ambas as etapas da `API-03` sobre o candidato final `f31c65345e6d8860028f7810b80f94c92a1ae555` foram **CONCLUÍDAS** com aprovação integral da matriz funcional:

1. **Execução original (`origin/docs/api-03-evidencias-f31c653:docs/validacao/API-03-EVIDENCIAS-f31c653.md`):**
   - Executada em `2026-12-04` (23:04–23:10 -03:00) em Docker Compose isolado (`api03-f31c653d`, PostgreSQL `18.6`).
   - Validou Flyway `V1`–`V5`, triggers V5, autenticação Basic + CSRF, papéis (`ADMINISTRADOR` vs `EDITOR`), ciclo completo de versões `v1 -> v2 -> v3 -> reativar v1` sem criar `v4` (`4` registros de auditoria), fluxo clínico (`200`, `400`, `415`, `422`, recuperação `200`), `FluxoClinicoIntegracaoTest` (`6/6`), `npm run check` (`6` arquivos / `144` testes) e inspeção interativa em Chromium headless (Playwright) para `administrador` e `editor`.
2. **Reprodução independente (`origin/docs/roteiro-validacao-auth-v3:docs/validacao/API-03-REPRODUCAO-f31c653.md`):**
   - Executada em `2026-12-04` (horário de Fortaleza, UTC−03) por outro executor (`Codex (OpenAI)`) no mesmo SHA `f31c65345e6d8860028f7810b80f94c92a1ae555`, em Windows 11 x64 com PostgreSQL `18.6` local recém-inicializado (`127.0.0.1:55432`), Gateway (`127.0.0.1:18080`), Vite (`127.0.0.1:15173`) e Microsoft Edge headless (`Playwright 1.65.2`).
   - Obteve **`PASSOU`** em toda a matriz (Flyway `V1`–`V5`, triggers, saúde, Basic/CSRF, papéis, `v1 -> v2 -> v3 -> v1`, fluxo clínico, `FluxoClinicoIntegracaoTest` `6/6`, auditoria de transmissões, `npm run check` com `6` arquivos / `144` testes e UI no navegador por papel), registrando apenas divergências operacionais de ambiente/automação (sem impacto funcional) e observação de `404` em `/favicon.ico` mais os `403` esperados quando `editor` acessa `Auditoria`.

---

## 7. Reavaliação de `OBJ03` (`c793183` → `f31c653`)

### 7.1. Mudanças entre `c793183` e `f31c653` no caminho crítico clínico

`git diff --stat c793183..f31c653` mostra **`151` arquivos alterados (`+17272 / -2009`)**. As principais alterações que afetam o caminho crítico de `POST /api/v1/clinical/requests` (já presentes desde `a8c0bc4` e mantidas sem alteração em `fhirsus/` até `f31c653`) são:

1. **Cache de configuração ativa e regras/expressões compiladas (`PR #66` e `PR #130`):** `ConfigService.ativaVersionada()` mantém cache em memória para evitar reparsear o JSON quando `(id, versao)` não mudou, e o motor reutiliza expressões compiladas.
2. **Auditoria síncrona de transmissões (`DB-02` / `PR #144`):** `AuditoriaTransmissaoWeb` + `TentativaTransmissao` executam duas gravações síncronas em PostgreSQL por requisição clínica bem-sucedida (`EventoTransmissao` antes do despacho ao laboratório e desfecho antes da resposta `200`).
3. **Alinhamento de erros clínicos, auditoria e mídia `415` (`API-01` / `PR #155` e PRs intermediários):** refinamento de tratamento de erros, preservação de `value[x]` e normalização da resposta do laboratório.
4. **Autenticação e segurança (`PR #92`, `PR #141`):** `SecurityConfig` mantém `POST /api/v1/clinical/requests` liberado (`permitAll`), passando pela cadeia de filtros do Spring Security.

### 7.2. Medição controlada de `OBJ03` em `f31c653` (PostgreSQL `18.6` + Compose limpo)

- **Alvo:** `POST http://127.0.0.1:8080/api/v1/clinical/requests` (`Content-Type: application/fhir+json`) com o payload `ServiceRequest.fhir` de `exemplos-mapeamento-mvp.json` e `mapeamento-mvp-sintetico.json` ativo (`v1`), após aquecimento de `50` requisições (`5 req/s`).
- **Janela medida (`obj03-5rps-150`):** `5 req/s` (`150` requisições em `29,842 s`, vazão efetiva `5,026 req/s`), com validação HAPI FHIR R4, cache de configuração ativa, laboratório mock interno e auditoria síncrona em PostgreSQL `18.6`.

| Execução / Amostra | Taxa-alvo | Requisições | `min` | `p50` | `média` | `p95` | `p99` | `max` | Vazão efetiva | Erros (`HTTP != 200` / Bundle inválido) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Histórico `c793183`** *(referência pré-DB-02/auth)* | `5 req/s` | `3000` (`600 s`) | — | — | — | `47,49 ms` | — | — | `5,000 req/s` | `0/3000 (0,000%)` |
| **Aquecimento `f31c653`** *(Compose + PG 18.6)* | `5 req/s` | `50` (`9,849 s`) | `46,20 ms` | `53,62 ms` | `57,99 ms` | `85,00 ms` | `109,86 ms` | `115,61 ms` | `5,077 req/s` | `0/50 (0,000%)` |
| **Medição `f31c653`** *(Compose + PG 18.6)* | `5 req/s` | `150` (`29,842 s`) | **`38,72 ms`** | **`46,86 ms`** | **`48,25 ms`** | **`63,58 ms`** | **`82,01 ms`** | **`94,36 ms`** | **`5,026 req/s`** | **`0/150 (0,000%)`** |

- **Atraso máximo de agendamento do gerador de carga na janela medida:** `0,22 ms` (`0,22 ms` no aquecimento).
- **Parecer sobre `OBJ03`:** A meta do `OBJ03` (`p95 <= 2000 ms` e taxa de falhas não induzidas `< 1%`) foi atendida com ampla margem em `f31c653` (`p95 = 63,58 ms`, ~`3,2%` do teto de `2000 ms`; `0,000%` de erros). O valor histórico `47,49 ms` de `c793183` serve apenas como referência anterior às mudanças de cache, segurança e auditoria síncrona; os `63,58 ms` medidos agora refletem o código final em `f31c653` com PostgreSQL `18.6` real e `DB-02` ativo.

---

## 8. Débitos e pendências remanescentes

1. **`OBJ02` não medido formalmente:** A meta de redução de pelo menos `20%` no esforço/tempo de adaptação (em horas) não possui medição cronometrada comparativa entre participantes no projeto; há apenas comprovação funcional da adaptação via configuração sem alterar código-fonte.
2. **Item `Auditoria` visível na UI para `EDITOR` (`#95` / `#84`):** Em `frontend/src/components/layout/AppShell.tsx`, o botão de navegação `Auditoria` segue visível quando autenticado como `EDITOR` (ao contrário de `Contas`, oculto para não administradores). Ao clicar, o servidor bloqueia corretamente com HTTP `403` e a UI exibe a mensagem de acesso negado.
3. **Suíte automatizada Maven (`./mvnw -B clean verify`) restrita a H2:** Nenhum teste da suíte Maven usa Testcontainers ou PostgreSQL real; a aplicação de `V1`–`V5` (incluindo `db/protecao/postgresql/V5__proteger_auditoria.sql`) depende da validação em banco PostgreSQL real, compensada pelas execuções em PostgreSQL `18.6` no Compose (`qa02-f31c653d`, `API-03-EVIDENCIAS-f31c653.md`) e na instalação local (`API-03-REPRODUCAO-f31c653.md`).
4. **Escopo temporal da reavaliação de `OBJ03` em `f31c653`:** A medição em `f31c653` cobriu `150` requisições (`29,842 s` a `5,026 req/s`) após aquecimento de `50` requisições; suficiente para confirmar ausência de regressão pós-`c793183` com `DB-02` ativo, porém mais curta que a bateria histórica de `10 minutos` (`3.000` requisições).
5. **Limpeza e higiene de credenciais:** Stack `qa02-f31c653d` encerrada ao término da validação com `docker compose -p qa02-f31c653d down --volumes`. Nenhuma senha, cookie ou token foi registrado neste documento.
