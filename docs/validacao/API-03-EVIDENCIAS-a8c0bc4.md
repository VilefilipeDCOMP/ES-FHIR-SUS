# Evidências de validação em ambiente limpo — API-03 (`a8c0bc4`)

## 1. Identificação e ambiente

- **SHA validado:** `a8c0bc4d6db4447924fc7392d02dd80afebe046b`
- **Branch de origem:** `origin/dev` (`docs(roteiro): atualizar roteiro da api-03 e readme com entregas da dev (#156)`, `2026-12-04 20:28:10 -0300`)
- **Branch local do ensaio:** `docs/api-03-evidencias-a8c0bc4`
- **Data de execução:** `2026-12-04`
- **Sistema operacional:** `Linux sandbox 7.3.5-arch1-1 #1 SMP PREEMPT_DYNAMIC x86_64` (Arch Linux)
- **Modo de execução:** Docker Compose com projeto exclusivo `api03-a8c0bc4d` e banco/volume novo (`DB_NAME=fhirsus_api03`, `DB_USER=fhirsus_api03`).
- **Isolamento de portas e containers:** As portas `8080` e `5173` estavam livres. O container preexistente `fhirsus-pg-demo` ocupava a porta `5432` no host, porém o serviço `db` do `docker-compose.yml` opera apenas na rede interna do Compose (`5432/tcp` sem publicação no host), não havendo conflito.

### Versões das ferramentas

| Ferramenta | Versão observada |
| :--- | :--- |
| Git (`git rev-parse HEAD`) | `a8c0bc4d6db4447924fc7392d02dd80afebe046b` |
| Docker (`docker --version`) | `Docker version 29.10.0, build fdd4b8e5da` |
| Docker Compose (`docker compose version`) | `Docker Compose version 5.8.0` |
| PostgreSQL (`docker compose -p api03-a8c0bc4d exec -T db psql --version`) | `psql (PostgreSQL) 18.6 (Debian 18.6-1.pgdg12+2)` |
| Node.js (`/usr/bin/node --version` usado no frontend) | `v20.20.2` (obs.: `/home/vile/.local/bin/node` `v26.8.1` presente no PATH padrão; `PATH="/usr/bin:$PATH"` usado para `npm run check`) |
| npm (`npm --version`) | `11.19.0` |
| Java host (`java -version` para suíte Maven) | `openjdk version "21.0.13.1" 2026-11-17` (compilação `--release 17`) |
| Maven Wrapper (`./fhirsus/mvnw -version`) | `Apache Maven 3.10.1` |
| Chromium headless (verificação UI) | `Chromium 158.0.8127.36 Arch Linux` |

## 2. Subida da stack, Flyway V1–V5, contas demo e triggers V5

Comando executado (senhas locais temporárias omitidas):

```bash
DB_NAME=fhirsus_api03 DB_USER=fhirsus_api03 DB_PASSWORD=<SENHA_LOCAL_DB> \
FHIRSUS_DEMO_ADMIN_PASSWORD=<SENHA_LOCAL_ADMIN> \
FHIRSUS_DEMO_EDITOR_PASSWORD=<SENHA_LOCAL_EDITOR> \
docker compose -p api03-a8c0bc4d up --build -d
```

Estado dos containers (`docker compose -p api03-a8c0bc4d ps`):

```text
NAME                        IMAGE                     COMMAND                  SERVICE    CREATED          STATUS                    PORTS
api03-a8c0bc4d-backend-1    api03-a8c0bc4d-backend    "java -jar /app/app.…"   backend    24 seconds ago   Up 18 seconds (healthy)   0.0.0.0:8080->8080/tcp, [::]:8080->8080/tcp
api03-a8c0bc4d-db-1         postgres:18.6-bookworm    "docker-entrypoint.s…"   db         24 seconds ago   Up 23 seconds (healthy)   5432/tcp
api03-a8c0bc4d-frontend-1   api03-a8c0bc4d-frontend   "/docker-entrypoint.…"   frontend   24 seconds ago   Up 7 seconds              0.0.0.0:5173->80/tcp, [::]:5173->80/tcp
```

Histórico Flyway (`SELECT installed_rank, version, description, success FROM flyway_schema_history ORDER BY installed_rank`):

```text
 installed_rank | version |      description      | success 
----------------+---------+-----------------------+---------
              1 | 1       | config e auditoria    | t
              2 | 2       | trava ativacao config | t
              3 | 3       | usuarios              | t
              4 | 4       | auditoria transmissao | t
              5 | 5       | proteger auditoria    | t
(5 rows)
```

Contas demo (`SELECT login, papel, ativo FROM usuario ORDER BY login`):

```text
     login     |     papel     | ativo 
---------------+---------------+-------
 administrador | ADMINISTRADOR | t
 editor        | EDITOR        | t
(2 rows)
```

Triggers de proteção da V5 (`pg_trigger`):

```text
        tabela         |             tgname             
-----------------------+--------------------------------
 auditoria_mapeamento  | proteger_auditoria_mapeamento
 auditoria_transmissao | proteger_auditoria_transmissao
(2 rows)
```

## 3. Saúde, Basic Auth, CSRF e papéis

- `GET http://localhost:8080/api/v1/health` → `200`:
  `{"status":"UP","timestamp":"2026-12-04T23:31:16.815334909Z","gateway":"FHIR-SUS+","versao":"1.0.0","detalhes":{"padrao":"HL7 FHIR R4","recorte":"Gateway-Clinico","fluxo":"ServiceRequest - Legado - Lab - DiagnosticReport/Observation"}}`
- `GET http://localhost:8080/actuator/health` → `200`:
  `{"components":{"db":{"details":{"database":"PostgreSQL","validationQuery":"isValid()"},"status":"UP"},...},"groups":["liveness","readiness"],"status":"UP"}`
- `GET /api/config/ativa` sem credencial → `401` com `WWW-Authenticate: Basic realm="FHIR SUS+", charset="UTF-8"`:
  `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"login","diagnostics":"Credenciais ausentes ou inválidas"}]}`
- `GET /api/auth/me` com Basic (`administrador`) → `200`:
  `{"usuario":"administrador","papel":"ADMINISTRADOR"}`, header `X-XSRF-TOKEN` presente (`true`) e cookie `XSRF-TOKEN` presente (`true`) (valores não registrados).
- `POST /api/config` sem header `X-XSRF-TOKEN` → `403`:
  `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"forbidden","diagnostics":"Acesso negado"}]}`
- `POST /api/config` com Basic, cookie `XSRF-TOKEN` e header `X-XSRF-TOKEN` (`mapeamento-mvp-sintetico.json`) → `201`:
  `{"versao":1,"ativa":true,"validada":true,"criadoEm":"2026-12-04T23:31:18.841042661","criadoPor":"administrador"}`
- `GET /api/config/ativa` (`administrador`) → `200` (`versao: 1`).
- Controle de papéis:
  - `GET /api/auditoria` como `editor` → `403`: `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"forbidden","diagnostics":"Acesso negado"}]}`
  - `GET /api/usuarios` como `editor` → `403`: `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"forbidden","diagnostics":"Acesso negado"}]}`
  - `GET /api/usuarios` como `administrador` → `200`: `[{"id":1,"login":"administrador","papel":"ADMINISTRADOR","ativo":true},{"id":2,"login":"editor","papel":"EDITOR","ativo":true}]`

## 4. Troca de versão e reativação (`v1 -> v2 -> v3 -> v1`)

- `POST /api/config` (`CLINICA_DEMO_V2`) → `201`: `{"versao":2,"ativa":true,"validada":true,"criadoEm":"2026-12-04T23:31:26.420369031","criadoPor":"administrador"}`
- `POST /api/config` (`CLINICA_DEMO_V3`) → `201`: `{"versao":3,"ativa":true,"validada":true,"criadoEm":"2026-12-04T23:31:26.508565201","criadoPor":"administrador"}`
- `GET /api/config/versoes` antes da reativação → `200`: versões `3` (`ativa: true`), `2` (`ativa: false`), `1` (`ativa: false`).
- `GET /api/auditoria` antes da reativação → `200`: 3 registros (`null -> 1`, `1 -> 2`, `2 -> 3`), todos com `responsavel: "administrador"`.
- `POST /api/config/versoes/1/reativar` → `200`:
  `{"versao":1,"ativa":true,"validada":true,"criadoEm":"2026-12-04T23:31:18.841043","criadoPor":"administrador"}`
- `GET /api/config/versoes` após reativação → `200`: mantém exatamente 3 versões (`3` inativa, `2` inativa, `1` ativa), sem criação de `v4`.
- `GET /api/auditoria` após reativação → `200`: 4 registros em ordem decrescente:
  1. `versaoAtual: 1`, `versaoAnterior: 3`, `responsavel: "administrador"` (`2026-12-04T23:31:26.745052Z`)
  2. `versaoAtual: 3`, `versaoAnterior: 2`, `responsavel: "administrador"` (`2026-12-04T23:31:26.510772Z`)
  3. `versaoAtual: 2`, `versaoAnterior: 1`, `responsavel: "administrador"` (`2026-12-04T23:31:26.422070Z`)
  4. `versaoAtual: 1`, `versaoAnterior: null`, `responsavel: "administrador"` (`2026-12-04T23:31:18.843846Z`)

## 5. Fluxo clínico, falhas e auditoria de transmissões

### Pedidos clínicos manuais contra o Gateway (`POST /api/v1/clinical/requests`)

| Cenário | Status HTTP | Trecho observado |
| :--- | :--- | :--- |
| `ServiceRequest.fhir` (`2345-7`) | `200` | `X-Correlation-Id: 043870c7-b08e-4e0e-81b2-5b05c36535e1`; `Bundle` `type: "collection"` com `DiagnosticReport` (`id: "f21675c1-c3f4-4e9c-b918-03634f2029aa"`) e `Observation` |
| Payload vazio `{}` | `400` | `OperationOutcome` (`code: "structure"`, `diagnostics: "Payload JSON de entrada está vazio ou malformado"`) |
| Código sem equivalência (`9999-9`) | `422` | `OperationOutcome` (`code: "not-supported"`, `diagnostics: "[CODIGO_SEM_EQUIVALENCIA] O código de origem não possui equivalência na tabela. Caminho no mapeamento: $.code.coding[0].code"`) |
| `ServiceRequest` sem `code` | `422` | `OperationOutcome` (`code: "required"`, `diagnostics: "Código do exame (code.coding.code) ausente no ServiceRequest"`) |
| `Content-Type: text/plain` | `415` | `OperationOutcome` (`code: "not-supported"`, `diagnostics: "Content-Type de requisição não suportado"`) |
| Recuperação com `ServiceRequest.fhir` válido | `200` | `X-Correlation-Id: 8874063e-7e9b-4443-ae83-602d56ba353e` |

### Teste automatizado de falha/timeout do laboratório (`502` / `504` / recuperação)

Executado separadamente dos pedidos manuais no PostgreSQL novo:

```bash
cd fhirsus && ./mvnw -B '-Dtest=FluxoClinicoIntegracaoTest' test
```

- **Resultado observado:** `Tests run: 6, Failures: 0, Errors: 0, Skipped: 0` (`BUILD SUCCESS`, `18.935 s`).
- Inclui a verificação automatizada com servidor HTTP de laboratório simulado para `502` (`deveResponderComErroQuandoLaboratorioFalharEProcessarProximoPedido`), `504` (`deveRecuperarCom200AposTimeoutDoLaboratorio`) e recuperação com `200`.

### Auditoria de transmissões (`/api/auditoria/transmissoes`)

- `GET /api/auditoria/transmissoes?page=0&size=20` (`administrador`) → `200`, `page.totalElements: 5`:
  - `8874063e-7e9b-4443-ae83-602d56ba353e` (`versaoConfiguracao: 1`, `statusHttp: 200`) — coincide com `X-Correlation-Id` da recuperação
  - `9a95bec3-e548-467e-9d76-89a3f4889aff` (`versaoConfiguracao: null`, `statusHttp: 422`, `etapaFalha: "VALIDACAO_ENTRADA"`, `codigoFalha: "ENTRADA_INVALIDA"`)
  - `57b67f0d-ac23-4810-b216-5a3781b54843` (`versaoConfiguracao: 1`, `statusHttp: 422`, `etapaFalha: "CONVERSAO_ENTRADA"`, `codigoFalha: "FALHA_CONVERSAO"`)
  - `5b753ef7-3e86-49db-98e7-d327ce771f17` (`versaoConfiguracao: null`, `statusHttp: 400`, `etapaFalha: "VALIDACAO_ENTRADA"`, `codigoFalha: "ENTRADA_INVALIDA"`)
  - `043870c7-b08e-4e0e-81b2-5b05c36535e1` (`versaoConfiguracao: 1`, `statusHttp: 200`) — coincide com `X-Correlation-Id` do primeiro pedido válido
  - Nenhum payload clínico, credencial ou senha foi exposto na resposta.
- `GET /api/auditoria/transmissoes` (`editor`) → `403`:
  `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"forbidden","diagnostics":"Acesso negado"}]}`

## 6. Frontend (`npm run check` e verificação da UI em `http://localhost:5173`)

### Verificação de código (`frontend/`)

```bash
cd frontend && PATH="/usr/bin:$PATH" npm ci && PATH="/usr/bin:$PATH" CI=true npm run check
```

- `typecheck` (`tsc -b --pretty false`): **PASSOU**
- `lint` (`eslint . --max-warnings=0`): **PASSOU**
- `test:ci` (`vitest run`): **PASSOU** — `Test Files 6 passed (6)`, `Tests 115 passed (115)` (`18.54s`)
- `build` (`tsc -b && vite build`): **PASSOU** (`dist/` gerado em `1.55s`)

### Verificação da interface em `http://localhost:5173` (Chromium headless)

- **Como `administrador`:**
  - Login realizado com sucesso; barra superior exibe papel `ADMINISTRADOR` e acesso a `Mapeamento`, `Auditoria`, `Contas` e `Sair`.
  - No editor de `Mapeamento De-Para`, controles `Carregar JSON`, `Validar`, `Testar`, `Reativar versão` e `Salvar mapeamento` estão disponíveis, com as regras carregadas da configuração ativa (`v1`, `ServiceRequest.toFHIR` com 8 regras).
  - Ao acionar `Reativar versão`, o modal `"Reativar versão histórica"` abre normalmente.
  - Em `Auditoria`, a aba `Versões de configuração` exibe os 4 registros (`v1 <- v3`, `v3 <- v2`, `v2 <- v1`, `v1 <- —`) e a aba `Transmissões clínicas` exibe os 5 registros com correlação (`8874063e-...`, `043870c7-...` etc.).
  - Em `Contas`, lista as contas `administrador` e `editor` ativas, além do formulário de cadastro.
  - Zero erros de console e zero falhas de rede durante o fluxo do `administrador`.
- **Como `editor`:**
  - Login realizado após logout; exibe papel `EDITOR` com `Mapeamento` (`Validar`, `Testar`, `Reativar versão`, `Salvar mapeamento`) disponível e o item `Contas` oculto da navegação.
  - O item `Auditoria` permanece visível na navegação e, ao ser clicado, o backend responde `403` em `GET /api/auditoria` e a UI exibe a mensagem de acesso negado (`"Acesso negado pelo servidor (HTTP 403) ... A consulta de auditoria é restrita ao papel ADMINISTRADOR."`).
  - Zero erros de console durante o fluxo do `editor`.

## 7. Matriz de validação

| Cenário | Resultado | Observações |
| :--- | :--- | :--- |
| Flyway V1–V5 e contas demo | **PASSOU** | 5 migrações (`t`), 2 contas ativas (`administrador`, `editor`), 2 triggers V5 em `pg_trigger` |
| Saúde (`/api/v1/health`, `/actuator/health`) | **PASSOU** | `200` e `UP` |
| Basic Auth e CSRF | **PASSOU** | `401` sem credencial (`OperationOutcome` `login`), `403` sem CSRF, `201` com cookie + `X-XSRF-TOKEN` |
| Papéis (`ADMINISTRADOR` vs `EDITOR`) | **PASSOU** | `administrador` acessa `/api/auditoria` e `/api/usuarios` (`200`); `editor` recebe `403` |
| Versões e reativação | **PASSOU** | `v1 -> v2 -> v3`, `POST /api/config/versoes/1/reativar` (`200`), `v1` ativa sem `v4`, 4 auditorias |
| Clínica e falhas | **PASSOU** | Manuais: `200`, `400`, `422` (`9999-9` e sem `code`), `415`, recuperação `200`; `FluxoClinicoIntegracaoTest` (automatizado): 6/6 (`502`, `504`, recuperação) |
| Auditoria de transmissões | **PASSOU** | `200` paginado para `administrador` (5 registros, correlação por `X-Correlation-Id`, sem payload/senhas); `403` para `editor` |
| Frontend (`npm run check` + UI) | **PASSOU** | `npm run check` (6 arquivos / 115 testes); UI validada em `http://localhost:5173` para `administrador` e `editor` |
| Reprodução independente por outro integrante | **PENDENTE** | Aguardando reprodução independente por outro integrante da equipe no SHA `a8c0bc4d6db4447924fc7392d02dd80afebe046b` |
