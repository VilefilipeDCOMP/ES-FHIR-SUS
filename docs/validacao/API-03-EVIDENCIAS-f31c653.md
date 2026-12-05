# Evidências de Validação — API-03 (`f31c653`)

- **SHA completo:** `f31c65345e6d8860028f7810b80f94c92a1ae555`
- **Branch de origem:** `origin/dev` (validação registrada na branch local `docs/api-03-evidencias-f31c653`)
- **Data da execução:** 2026-12-04 (23:04–23:10 -03:00)
- **Sistema Operacional:** `Linux 7.3.5-arch1-1 x86_64` (`Arch Linux`)
- **Modo de execução:** Docker Compose isolado (`-p api03-f31c653d`) com banco e volume novos (`DB_NAME=fhirsus_api03`, `DB_USER=fhirsus_api03`)

> **Nota de segurança:** Senhas temporárias locais, valores de cookies e tokens `XSRF-TOKEN` / `Basic` foram omitidos deste documento conforme exigido pelo roteiro.

---

## 1. Versões do Ambiente

```text
$ git rev-parse HEAD
f31c65345e6d8860028f7810b80f94c92a1ae555

$ docker --version
Docker version 29.10.0, build fdd4b8e5da

$ docker compose version
Docker Compose version 5.8.0

$ docker compose -p api03-f31c653d exec -T db psql --version
psql (PostgreSQL) 18.6 (Debian 18.6-1.pgdg12+2)

$ /usr/bin/node --version
v20.20.2

$ PATH="/usr/bin:$PATH" npm --version
12.2.3
```

---

## 2. Subida Isolada, Flyway V1–V5, Contas e Triggers

Comando de subida:

```sh
DB_NAME=fhirsus_api03 DB_USER=fhirsus_api03 DB_PASSWORD='<SENHA_LOCAL_DO_BANCO>' \
FHIRSUS_DEMO_ADMIN_PASSWORD='<SENHA_LOCAL_DO_ADMIN>' \
FHIRSUS_DEMO_EDITOR_PASSWORD='<SENHA_LOCAL_DO_EDITOR>' \
docker compose -p api03-f31c653d up --build -d
```

Estado dos contêineres (`docker compose -p api03-f31c653d ps`):

```text
NAME                        IMAGE                     COMMAND                  SERVICE    CREATED          STATUS                    PORTS
api03-f31c653d-backend-1    api03-f31c653d-backend    "java -jar /app/app.…"   backend    24 seconds ago   Up 18 seconds (healthy)   0.0.0.0:8080->8080/tcp, [::]:8080->8080/tcp
api03-f31c653d-db-1         postgres:18.6-bookworm    "docker-entrypoint.s…"   db         24 seconds ago   Up 24 seconds (healthy)   5432/tcp
api03-f31c653d-frontend-1   api03-f31c653d-frontend   "/docker-entrypoint.…"   frontend   24 seconds ago   Up 7 seconds              0.0.0.0:5173->80/tcp, [::]:5173->80/tcp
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

Triggers de proteção da V5 em `pg_trigger`:

```sql
SELECT tgrelid::regclass AS tabela, tgname
FROM pg_trigger
WHERE NOT tgisinternal AND tgrelid IN ('public.auditoria_mapeamento'::regclass,
                                      'public.auditoria_transmissao'::regclass)
ORDER BY tabela, tgname;
```

```text
        tabela         |             tgname             
-----------------------+--------------------------------
 auditoria_mapeamento  | proteger_auditoria_mapeamento
 auditoria_transmissao | proteger_auditoria_transmissao
(2 rows)
```

---

## 3. Saúde, Autenticação Basic, CSRF e Papéis

- **Saúde (`GET /api/v1/health`):** `200`
  `{"status":"UP","timestamp":"2026-12-05T02:05:42.347786836Z","gateway":"FHIR-SUS+","versao":"1.0.0","detalhes":{"recorte":"Gateway-Clinico","fluxo":"ServiceRequest - Legado - Lab - DiagnosticReport/Observation","padrao":"HL7 FHIR R4"}}`
- **Actuator (`GET /actuator/health`):** `200` (`"status":"UP"`, componente `db` com `"database":"PostgreSQL","status":"UP"`).
- **Sem credencial (`GET /api/config/ativa`):** `401`
  `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"login","diagnostics":"Credenciais ausentes ou inválidas"}]}`
- **Sessão autenticada (`GET /api/auth/me` como `administrador`):** `200`
  `{"usuario":"administrador","papel":"ADMINISTRADOR"}`
  Header `X-XSRF-TOKEN` presente: `True`; cookie `XSRF-TOKEN` presente: `True`.
- **POST sem CSRF (`POST /api/config` como `administrador` sem `X-XSRF-TOKEN`):** `403`
  `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"forbidden","diagnostics":"Acesso negado"}]}`
- **POST com CSRF (`POST /api/config` com `mapeamento-mvp-sintetico.json`):** `201`
  `{"versao":1,"ativa":true,"validada":true,"criadoEm":"2026-12-05T02:05:44.702182560","criadoPor":"administrador"}`
- **Papéis (`administrador` vs `editor`):**
  - `GET /api/auditoria` (`administrador`): `200`
  - `GET /api/auditoria` (`editor`): `403` `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"forbidden","diagnostics":"Acesso negado"}]}`
  - `GET /api/usuarios` (`administrador`): `200` `[{"id":1,"login":"administrador","papel":"ADMINISTRADOR","ativo":true},{"id":2,"login":"editor","papel":"EDITOR","ativo":true}]`
  - `GET /api/usuarios` (`editor`): `403` `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"forbidden","diagnostics":"Acesso negado"}]}`

---

## 4. Troca de Versão e Reativação (`v1 -> v2 -> v3 -> v1`)

- Criação `v2` (`"CLINICA_DEMO"` -> `"CLINICA_DEMO_V2"`): `201` (`"versao":2,"ativa":true,"criadoPor":"administrador"`)
- Criação `v3` (`"CLINICA_DEMO"` -> `"CLINICA_DEMO_V3"`): `201` (`"versao":3,"ativa":true,"criadoPor":"administrador"`)
- Antes da reativação:
  - `GET /api/config/versoes`: `[(3, True), (2, False), (1, False)]`
  - `GET /api/config/ativa`: versão `3` ativa
  - `GET /api/auditoria`: transições `(2 -> 3, administrador)`, `(1 -> 2, administrador)`, `(None -> 1, administrador)`
- Reativação da `v1` (`POST /api/config/versoes/1/reativar`): `200`
  `{"versao":1,"ativa":true,"validada":true,"criadoEm":"2026-12-05T02:05:44.702183","criadoPor":"administrador"}`
- Após a reativação:
  - `GET /api/config/ativa`: versão `1` ativa
  - `GET /api/config/versoes`: `[(3, False), (2, False), (1, True)]` (sem criação de `v4`)
  - `GET /api/auditoria`: 4 registros registrados em ordem decrescente:
    - `3 -> 1` (`responsavel`: `administrador`)
    - `2 -> 3` (`responsavel`: `administrador`)
    - `1 -> 2` (`responsavel`: `administrador`)
    - `null -> 1` (`responsavel`: `administrador`)

---

## 5. Fluxo Clínico Manual (PostgreSQL novo)

Endpoint: `POST /api/v1/clinical/requests` com `ServiceRequest.fhir` de `fhirsus/src/main/resources/exemplos-mapeamento-mvp.json`:

- **Pedido válido (`application/fhir+json`):** `200`
  - `X-Correlation-Id`: `22674fd9-6ecc-4838-ac18-75d826282f5f`
  - Corpo: `Bundle` (`type`: `collection`), entradas `['DiagnosticReport', 'Observation']`.
- **Payload `{}` (`application/fhir+json`):** `400`
  `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"structure","diagnostics":"Payload JSON de entrada está vazio ou malformado","expression":["payload"]}]}`
- **Código sem equivalência (`9999-9`, `application/fhir+json`):** `422`
  `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"not-supported","diagnostics":"[CODIGO_SEM_EQUIVALENCIA] O código de origem não possui equivalência na tabela. Caminho no mapeamento: $.code.coding[0].code"}]}`
- **Ausência de `code` (`application/fhir+json`):** `422`
  `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"required","diagnostics":"Código do exame (code.coding.code) ausente no ServiceRequest","expression":["ServiceRequest.code"]}]}`
- **`Content-Type: text/plain`:** `415`
  `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"not-supported","diagnostics":"Content-Type de requisição não suportado","expression":["request.headers"]}]}`
- **Recuperação com pedido válido seguinte (`application/fhir+json`):** `200`
  - `X-Correlation-Id`: `4e091933-bfdf-468b-a607-05d5be4b72d9`
  - Corpo: `{"resourceType":"Bundle","id":"bundle-laudo-ad606298-a5d2-45e4-9338-91541e036c92","type":"collection",...}`

---

## 6. Suíte Automatizada de Falha e Recuperação (`502` / `504`)

> **Identificação explícita:** Evidência obtida via **teste automatizado** (`FluxoClinicoIntegracaoTest`), separado dos pedidos manuais executados contra o PostgreSQL novo do Compose.

```sh
cd fhirsus && ./mvnw -B '-Dtest=FluxoClinicoIntegracaoTest' test
```

Resultado observado:

```text
CQ02: HTTP 400 em 9 ms, pedido seguinte HTTP 200 em 77 ms
[INFO] Tests run: 6, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 14.51 s -- in br.ufs.fhirsus.scenarios.FluxoClinicoIntegracaoTest
[INFO] BUILD SUCCESS
```

---

## 7. Auditoria de Transmissões

- **`GET /api/auditoria/transmissoes?page=0&size=20` como `administrador`:** `200`
  - `page`: `{"size":20,"number":0,"totalElements":5,"totalPages":1}`
  - Registros observados (sem payload clínico nem senhas):
    - `id: "4e091933-bfdf-468b-a607-05d5be4b72d9"` | `versaoConfiguracao: 1` | `statusHttp: 200` (corresponde ao `X-Correlation-Id` de recuperação)
    - `id: "afaaafb1-64e9-496f-9597-7c3a3c67a57c"` | `versaoConfiguracao: null` | `statusHttp: 422` | `etapaFalha: "VALIDACAO_ENTRADA"` | `codigoFalha: "ENTRADA_INVALIDA"`
    - `id: "aec2c063-4f97-4239-9bac-fca8c79c8936"` | `versaoConfiguracao: 1` | `statusHttp: 422` | `etapaFalha: "CONVERSAO_ENTRADA"` | `codigoFalha: "FALHA_CONVERSAO"`
    - `id: "5e9a640d-c7ec-42a6-b587-aa18859c7843"` | `versaoConfiguracao: null` | `statusHttp: 400` | `etapaFalha: "VALIDACAO_ENTRADA"` | `codigoFalha: "ENTRADA_INVALIDA"`
    - `id: "22674fd9-6ecc-4838-ac18-75d826282f5f"` | `versaoConfiguracao: 1` | `statusHttp: 200` (corresponde ao `X-Correlation-Id` do primeiro pedido válido)
- **`GET /api/auditoria/transmissoes` como `editor`:** `403`
  `{"resourceType":"OperationOutcome","issue":[{"severity":"error","code":"forbidden","diagnostics":"Acesso negado"}]}`

---

## 8. Frontend (`npm ci`, `npm run check` e UI Headless)

### Verificação de código (`frontend/`)

```sh
cd frontend && PATH="/usr/bin:$PATH" npm ci && PATH="/usr/bin:$PATH" CI=true npm run check
```

- `npm ci`: `added 306 packages, and audited 313 packages in 4s`
- `typecheck` (`tsc -b --pretty false`): passou
- `lint` (`eslint . --max-warnings=0`): passou
- `test:ci` (`vitest run`): `Test Files  6 passed (6)`, `Tests  144 passed (144)` (26.02s)
- `build` (`tsc -b && vite build`): `✓ 68 modules transformed`, `✓ built in 2.18s`

### Verificação da interface em `http://localhost:5173` (Chromium headless via Playwright)

- **Como `administrador`:**
  - Login realizado com sucesso; barra superior exibe contexto `Mapeamento De-Para`, abas `Mapeamento`, `Auditoria`, `Contas` e `Sair`.
  - Ações `Validar`, `Testar`, `Reativar versão` e `Salvar mapeamento` disponíveis e operacionais.
  - Aba `Auditoria` exibe histórico de ativações (`Versões de configuração`) e aba `Transmissões clínicas` com status `200` e ID de correlação `22674fd9...`.
  - Aba `Contas` lista `administrador` e `editor`.
  - Zero erros de console e zero erros de rede inesperados.
- **Como `editor`:**
  - Login realizado com sucesso (`EDITOR`, `editor`).
  - Ações de mapeamento (`Validar`, `Testar`, `Reativar versão`, `Salvar mapeamento`) disponíveis; aba `Contas` oculta.
  - Ao acessar `Auditoria`, o servidor retorna `HTTP 403` esperado em `GET /api/auditoria` e a UI exibe: `Acesso negado pelo servidor (HTTP 403) — Usuário autenticado: editor (EDITOR). A consulta de auditoria é restrita ao papel ADMINISTRADOR.`

---

## 9. Matriz PASSOU / FALHOU

| Cenário | Resultado esperado | Status | Observação |
| :--- | :--- | :--- | :--- |
| Flyway V1–V5 e contas demo | 5 migrações bem-sucedidas; 2 contas ativas; triggers V5 | **PASSOU** | V1–V5 `t`; `administrador` e `editor` ativos; `proteger_auditoria_mapeamento` e `proteger_auditoria_transmissao` presentes |
| Saúde | `200` e `UP` | **PASSOU** | `/api/v1/health` e `/actuator/health` retornaram `200` (`UP`) |
| Basic e CSRF | `401`, `403`, `201` conforme passo 3 | **PASSOU** | `401` sem Basic; `200` `/api/auth/me` com cookie/header XSRF; `403` sem CSRF; `201` com CSRF |
| Papéis | admin consulta auditorias e usuários; editor recebe `403` | **PASSOU** | `administrador` `200` em `/api/auditoria` e `/api/usuarios`; `editor` `403` em ambos |
| Versões | v1→v2→v3; reativar v1 sem v4; 4 auditorias | **PASSOU** | `POST /api/config/versoes/1/reativar` retornou `200`, `v1` ativa sem `v4`, 4 registros (`null→1`, `1→2`, `2→3`, `3→1`) |
| Clínica e falhas | `200`, `400`, `415`, `422`, `502`, `504`, recuperação `200` | **PASSOU** | Manual (`200`, `400`, `415`, `422`, recuperação `200`); `502`/`504` e recuperação comprovados em `FluxoClinicoIntegracaoTest` (6/6, teste automatizado) |
| Auditoria de transmissões | `200` paginado para admin, `403` para editor; correlação por ID | **PASSOU** | `200` (`totalElements: 5`, correlação por `X-Correlation-Id`, sem payload/senhas); `403` para `editor` |
| Frontend | `npm ci`, `npm run check`, UI em `localhost:5173` por papel | **PASSOU** | 6 arquivos / 144 testes Vitest passando; UI validada como `administrador` e `editor` via Chromium headless |
| Reprodução independente por outro integrante | Outro integrante conclui no mesmo SHA `f31c653` | **PENDENTE** | Aguardando execução independente por outro integrante no mesmo SHA `f31c65345e6d8860028f7810b80f94c92a1ae555` |
