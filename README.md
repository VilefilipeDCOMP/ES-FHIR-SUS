# ES-FHIR-SUS

Plataforma de interoperabilidade clínica em **HL7 FHIR R4** composta por dois módulos:

- `fhirsus/`: backend Java 17 / Spring Boot 4.0.10 (API Gateway clínico, motor de conversão, validação HAPI FHIR R4, persistência de configurações e mock de laboratório).
- `frontend/`: interface React 19 + TypeScript + Vite para edição, validação e importação/exportação de regras de mapeamento.

## Versões de referência (alinhadas à CI)

- **Java:** 17 (OpenJDK / Temurin)
- **Node.js:** 24 LTS (compatível com `>=20.19.0 <25.0.0`; Node 25+ falha no Vitest sem `--localstorage-file`)
- **Maven:** 3.10+ (ou wrapper `fhirsus/mvnw`)

## Autenticação e autorização (migração V3)

A migração Flyway `V3__usuarios.sql` cria a tabela `usuario` e habilita login por **HTTP Basic** com dois papéis: `ADMINISTRADOR` e `EDITOR`.

| Papel | Acesso |
| :--- | :--- |
| `ADMINISTRADOR` | `/api/config/**`, `/api/auth/me` e `GET /api/auditoria` |
| `EDITOR` | `/api/config/**` e `/api/auth/me` (sem auditoria) |

### Rotas protegidas x públicas

| Rota | Proteção |
| :--- | :--- |
| `POST /api/config`, `POST /api/config/validar`, `POST /api/config/testar` | Basic + CSRF (`ADMINISTRADOR` ou `EDITOR`) |
| `GET /api/config/ativa`, `GET /api/config/versoes` | Basic (`ADMINISTRADOR` ou `EDITOR`) |
| `GET /api/auditoria` | Basic (somente `ADMINISTRADOR`) |
| `GET /api/auth/me` | Basic (devolve identidade, papel e token CSRF) |
| `/api/v1/**`, `/mock/**`, `/actuator/health`, `/openapi.yaml` | Públicas |

A autenticação é **stateless**: não há `JSESSIONID`, e cada requisição protegida envia `Authorization: Basic ...`.

### Usuários de demonstração

As contas `administrador` e `editor` só são criadas na inicialização quando **as duas** variáveis abaixo estão definidas e a tabela `usuario` está vazia:

| Variável | Conta criada |
| :--- | :--- |
| `FHIRSUS_DEMO_ADMIN_PASSWORD` | `administrador` (papel `ADMINISTRADOR`) |
| `FHIRSUS_DEMO_EDITOR_PASSWORD` | `editor` (papel `EDITOR`) |

> As contas demo são apenas para desenvolvimento. Em ambiente real, cadastre os usuários diretamente na tabela `usuario` com hash BCrypt e não defina essas variáveis.

### CSRF nas rotas de escrita

O Gateway usa cookie `XSRF-TOKEN` (SameSite=Strict) + header `X-XSRF-TOKEN`. O fluxo é:

1. `GET /api/auth/me` com Basic — a resposta traz o header `X-XSRF-TOKEN` e o cookie `XSRF-TOKEN`.
2. Repetir esse mesmo valor no header `X-XSRF-TOKEN` em todo `POST`, junto com o cookie e o Basic.

Respostas de erro seguem `OperationOutcome` (`application/fhir+json`): sem credencial, `401` com `issue[0].code = "login"` e `WWW-Authenticate: Basic realm="FHIR SUS+"` (o desafio é omitido quando a requisição envia `X-Requested-With: XMLHttpRequest`, para não abrir o popup nativo do navegador); sem CSRF válido, `403` com `issue[0].code = "forbidden"`.

## Execução e verificação local

### Backend (`fhirsus/`)

```bash
cd fhirsus
mvn --batch-mode --no-transfer-progress verify
```

### Frontend (`frontend/`)

```bash
cd frontend
npm ci
npm run check
```

O comando `npm run check` executa em sequência sem watch mode: `typecheck`, `lint`, `test:ci` e `build`.

## Execução local ponta a ponta

> Os comandos abaixo assumem a **raiz do repositório** como diretório atual, exceto quando indicarem `cd`.

### 1. Banco de dados PostgreSQL

Crie o banco `fhirsus` e o usuário correspondente antes de subir o Gateway (as tabelas `config_versao`, `auditoria_mapeamento` e `usuario` são criadas automaticamente pelo Flyway na inicialização, nas migrações V1, V2 e V3):

```sql
CREATE USER fhirsus WITH PASSWORD 'fhirsus';
CREATE DATABASE fhirsus OWNER fhirsus;
```

### 2. Variáveis de ambiente e subida do Gateway + laboratório simulado

O laboratório simulado (`POST /mock/lab/pedidos`) sobe **embutido no próprio processo do Gateway**, na mesma porta `8080`.

**Linux / macOS (bash):**
```bash
cd fhirsus
export DB_URL="jdbc:postgresql://localhost:5432/fhirsus"
export DB_USER="fhirsus"
export DB_PASSWORD="fhirsus"
export FHIRSUS_DEMO_ADMIN_PASSWORD="admin-demo"
export FHIRSUS_DEMO_EDITOR_PASSWORD="editor-demo"
./mvnw spring-boot:run
```

**Windows (PowerShell):**
```powershell
cd fhirsus
$env:DB_URL="jdbc:postgresql://localhost:5432/fhirsus"
$env:DB_USER="fhirsus"
$env:DB_PASSWORD="fhirsus"
$env:FHIRSUS_DEMO_ADMIN_PASSWORD="admin-demo"
$env:FHIRSUS_DEMO_EDITOR_PASSWORD="editor-demo"
.\mvnw.cmd spring-boot:run
```

> As variáveis `FHIRSUS_DEMO_*` são opcionais: sem elas, nenhuma conta demo é criada. Elas só têm efeito quando a tabela `usuario` está vazia — em bancos já populados, use as credenciais existentes.
>
> **Variáveis opcionais do cliente de laboratório:** `lab.client.base-url` (padrão `http://localhost:8080/mock/lab`) e `lab.client.timeout-ms` (padrão `5000`, máximo permitido `30000`).

### 3. Carga da configuração de mapeamento ativa (com autenticação e CSRF)

Com o Gateway respondendo em `http://localhost:8080`, em outro terminal **na raiz do repositório**, autentique-se como `administrador` e carregue a configuração sintética inicial (`fhirsus/src/main/resources/mapeamento-p3-sintetico.json`). O `GET /api/auth/me` devolve o token CSRF que deve acompanhar os `POST`:

**Linux / macOS (bash):**
```bash
PAR="administrador:${FHIRSUS_DEMO_ADMIN_PASSWORD:-admin-demo}"

# 1) identidade + token CSRF (o cookie fica em cookies.txt)
TOKEN=$(curl -sS -u "$PAR" -c cookies.txt -D - -o /dev/null \
  "http://localhost:8080/api/auth/me" \
  | tr -d '\r' | awk 'tolower($1)=="x-xsrf-token:"{print $2}')

# 2) carrega e ativa a configuração
curl -sS -u "$PAR" -b cookies.txt -H "X-XSRF-TOKEN: $TOKEN" \
  -H "Content-Type: application/json" \
  --data-binary "@./fhirsus/src/main/resources/mapeamento-p3-sintetico.json" \
  -w '\nHTTP %{http_code}\n' \
  "http://localhost:8080/api/config"

# 3) confere a versão ativa
curl -sS -u "$PAR" "http://localhost:8080/api/config/ativa"
```

**Windows (PowerShell):**
```powershell
$senha = if ($env:FHIRSUS_DEMO_ADMIN_PASSWORD) { $env:FHIRSUS_DEMO_ADMIN_PASSWORD } else { "admin-demo" }
$par = "administrador:$senha"
$cabecalhos = @{ Authorization = "Basic " + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($par)) }

# 1) identidade + token CSRF (o cookie fica na sessão)
$me = Invoke-WebRequest -Uri "http://localhost:8080/api/auth/me" -Headers $cabecalhos -SessionVariable sessao -UseBasicParsing
$csrf = ($me.Headers["X-XSRF-TOKEN"] | Select-Object -First 1)
$cabecalhos["X-XSRF-TOKEN"] = $csrf

# 2) carrega e ativa a configuração
Invoke-RestMethod -Method Post -Uri "http://localhost:8080/api/config" -Headers $cabecalhos `
  -ContentType "application/json" -InFile ".\fhirsus\src\main\resources\mapeamento-p3-sintetico.json" `
  -WebSession $sessao

# 3) confere a versão ativa
Invoke-RestMethod -Uri "http://localhost:8080/api/config/ativa" -Headers $cabecalhos
```

> Com autenticação válida e nenhuma configuração carregada, `GET /api/config/ativa` responde `404` com `{"erro":"SEM_CONFIG_ATIVA", ...}` — é o estado esperado de banco novo. `GET /api/auditoria` exige o papel `ADMINISTRADOR` (o `editor` recebe `403`).

### 4. Subida do Frontend (`http://localhost:5173`)

O arquivo `frontend/.env` já define `VITE_USE_MOCK_API=false`, e `frontend/vite.config.ts` redireciona `/api` para `http://localhost:8080`:

```bash
cd frontend
npm ci
npm run check
npm run dev
```

### 5. Roteiro rápido dos fluxos principais

1. **Saúde da aplicação:** `GET http://localhost:8080/api/v1/health` e `GET http://localhost:8080/actuator/health` devem retornar `UP`.
2. **Gestão de mapeamento na UI (`http://localhost:5173`):** verificar carregamento da versão ativa (`GET /api/config/ativa`), validar alterações (`POST /api/config/validar`), importar/ativar nova versão (`POST /api/config`) e conferir a prévia local no botão **Testar**.
   > **Estado atual:** a UI da `dev` ainda não envia credenciais nem o token CSRF; até a integração do FE-03 (`feature/frontend-auth-auditoria`), as chamadas da interface a `/api/config/**` recebem `401`. Use os comandos do passo 3 para validar essas rotas enquanto o login não estiver disponível.
3. **Fluxo clínico síncrono (`POST http://localhost:8080/api/v1/clinical/requests`):** enviar o payload de exemplo `fhirsus/src/test/resources/fixtures/solicitacao-bundle-entrada.json` com `Content-Type: application/fhir+json` e confirmar retorno `200 OK` com `Bundle` `collection` (`DiagnosticReport` + `Observation`).
4. **Troca de versão / V3 / auditoria:** salvar 3 configurações válidas, conferir `/api/config/versoes`, `/api/config/ativa` e `/api/auditoria` (detalhes no passo 6).
5. **Erros e recuperação:** reproduzir 400/422/502/504 e confirmar que o pedido válido seguinte retorna `200` (detalhes no passo 7).

**Linux / macOS (bash):**
```bash
curl -fsS -X POST "http://localhost:8080/api/v1/clinical/requests" \
  -H "Content-Type: application/fhir+json" \
  --data-binary "@./fhirsus/src/test/resources/fixtures/solicitacao-bundle-entrada.json"
```

**Windows (PowerShell):**
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:8080/api/v1/clinical/requests" -ContentType "application/fhir+json" -InFile ".\fhirsus\src\test\resources\fixtures\solicitacao-bundle-entrada.json"
```

### 6. Flyway V3, troca de versão e auditoria

As migrações são aplicadas pelo Flyway na subida do Gateway:

| Migração | Efeito |
| :--- | :--- |
| `V1__config_e_auditoria.sql` | Cria `config_versao` e `auditoria_mapeamento`. |
| `V2__trava_ativacao_config.sql` | Cria a trava de ativação atômica (`config_ativacao`). |
| `V3__usuarios.sql` | Cria `usuario` (login, senha hash BCrypt, papel, ativo). |

Para conferir no PostgreSQL:

```sql
SELECT installed_rank, version, description, success
FROM flyway_schema_history
ORDER BY installed_rank;
```

#### Troca de versão (3 configurações)

Cada `POST /api/config` (com autenticação + CSRF) salva uma **nova versão**, marca-a como ativa e desativa a anterior. **Não existe endpoint de rollback**: para "voltar", salve novamente o conteúdo da versão desejada — isso cria uma nova versão, preservando a trilha de auditoria.

**Linux / macOS (bash):**
```bash
PAR="administrador:${FHIRSUS_DEMO_ADMIN_PASSWORD:-admin-demo}"
TOKEN=$(curl -sS -u "$PAR" -c cookies.txt -D - -o /dev/null "http://localhost:8080/api/auth/me" \
  | tr -d '\r' | awk 'tolower($1)=="x-xsrf-token:"{print $2}')

# v1: configuração sintética P3 (base)
curl -sS -u "$PAR" -b cookies.txt -H "X-XSRF-TOKEN: $TOKEN" -H "Content-Type: application/json" \
  --data-binary "@./fhirsus/src/main/resources/mapeamento-p3-sintetico.json" \
  "http://localhost:8080/api/config"

# v2: ajuste válido (adiciona/override simples). Aqui usamos a mesma config para demonstrar versionamento;
# em validação real, substitua por um JSON alterado (ex.: mudar codigo de exame ou constante).
curl -sS -u "$PAR" -b cookies.txt -H "X-XSRF-TOKEN: $TOKEN" -H "Content-Type: application/json" \
  --data-binary "@./fhirsus/src/main/resources/mapeamento-p3-sintetico.json" \
  "http://localhost:8080/api/config"

# v3: outra ativação
curl -sS -u "$PAR" -b cookies.txt -H "X-XSRF-TOKEN: $TOKEN" -H "Content-Type: application/json" \
  --data-binary "@./fhirsus/src/main/resources/mapeamento-p3-sintetico.json" \
  "http://localhost:8080/api/config"

# confere versão ativa, histórico e auditoria (auditoria só ADMIN)
curl -sS -u "$PAR" "http://localhost:8080/api/config/ativa"
curl -sS -u "$PAR" "http://localhost:8080/api/config/versoes"
curl -sS -u "$PAR" "http://localhost:8080/api/auditoria"
```

**Windows (PowerShell):** repita o passo 3 para obter `$cabecalhos`/`$sessao` com `X-XSRF-TOKEN` e então:

```powershell
1..3 | ForEach-Object {
  Invoke-RestMethod -Method Post -Uri "http://localhost:8080/api/config" -Headers $cabecalhos `
    -ContentType "application/json" -InFile ".\fhirsus\src\main\resources\mapeamento-p3-sintetico.json" `
    -WebSession $sessao
}
Invoke-RestMethod -Uri "http://localhost:8080/api/config/ativa" -Headers $cabecalhos
Invoke-RestMethod -Uri "http://localhost:8080/api/config/versoes" -Headers $cabecalhos
Invoke-RestMethod -Uri "http://localhost:8080/api/auditoria" -Headers $cabecalhos
```

Resultado esperado: `/api/config/ativa` aponta para a última versão; `/api/config/versoes` lista as versões em ordem decrescente; `/api/auditoria` registra cada ativação com `versaoAtual`, `versaoAnterior` e `responsavel`.

### 7. Cenários de erro e recuperação (API-03)

Todos os cenários abaixo devem terminar com uma requisição clínica **válida** retornando `200`, provando recuperação do Gateway.

**Linux / macOS (bash):**
```bash
BASE="http://localhost:8080"
OK="./fhirsus/src/test/resources/fixtures/solicitacao-bundle-entrada.json"

# 400 - payload vazio
curl -s -o /tmp/r400.json -w "400 -> %{http_code}\n" -X POST "$BASE/api/v1/clinical/requests" \
  -H "Content-Type: application/fhir+json" -d '{}'

# 422 - código de exame sem equivalência no mapa (COdigo_SEM_EQUIVALENCIA)
sed 's/EXAME-001/EXAME-NAO-MAPEADO/' "$OK" > /tmp/api03-422.json
curl -s -o /tmp/r422.json -w "422 -> %{http_code}\n" -X POST "$BASE/api/v1/clinical/requests" \
  -H "Content-Type: application/fhir+json" --data-binary "@/tmp/api03-422.json"

# 502 - falha simulada do laboratório (header só tem efeito com lab.mock.simulacao-habilitada=true)
curl -s -o /tmp/r502.json -w "502 -> %{http_code}\n" -X POST "$BASE/api/v1/clinical/requests" \
  -H "Content-Type: application/fhir+json" -H "X-Simular-Falha-Lab: true" \
  --data-binary "@$OK"

# 504 - timeout simulado: delay maior que lab.client.timeout-ms (padrão 5000 ms)
curl -s -o /tmp/r504.json -w "504 -> %{http_code}\n" -X POST "$BASE/api/v1/clinical/requests" \
  -H "Content-Type: application/fhir+json" -H "X-Simular-Delay-Lab-Ms: 7000" \
  --data-binary "@$OK"

# recuperação
curl -s -o /tmp/r200.json -w "recuperacao -> %{http_code}\n" -X POST "$BASE/api/v1/clinical/requests" \
  -H "Content-Type: application/fhir+json" --data-binary "@$OK"
```

**Windows (PowerShell):**
```powershell
$base = "http://localhost:8080"
$ok = ".\fhirsus\src\test\resources\fixtures\solicitacao-bundle-entrada.json"

# 400 - payload vazio
try { Invoke-WebRequest -Method Post -Uri "$base/api/v1/clinical/requests" -ContentType "application/fhir+json" -Body "{}" -UseBasicParsing } catch { "400 -> $([int]$_.Exception.Response.StatusCode)" }

# 422 - codigo de exame sem equivalencia no mapa
$pedido422 = (Get-Content $ok -Raw).Replace('EXAME-001', 'EXAME-NAO-MAPEADO')
try { Invoke-WebRequest -Method Post -Uri "$base/api/v1/clinical/requests" -ContentType "application/fhir+json" -Body $pedido422 -UseBasicParsing } catch { "422 -> $([int]$_.Exception.Response.StatusCode)" }

# 502 - falha simulada do laboratório
try { Invoke-WebRequest -Method Post -Uri "$base/api/v1/clinical/requests" -ContentType "application/fhir+json" -Headers @{ "X-Simular-Falha-Lab" = "true" } -InFile $ok -UseBasicParsing } catch { "502 -> $([int]$_.Exception.Response.StatusCode)" }

# 504 - timeout simulado (7000 ms > lab.client.timeout-ms padrão 5000 ms)
try { Invoke-WebRequest -Method Post -Uri "$base/api/v1/clinical/requests" -ContentType "application/fhir+json" -Headers @{ "X-Simular-Delay-Lab-Ms" = "7000" } -InFile $ok -UseBasicParsing } catch { "504 -> $([int]$_.Exception.Response.StatusCode)" }

# recuperação
$r = Invoke-WebRequest -Method Post -Uri "$base/api/v1/clinical/requests" -ContentType "application/fhir+json" -InFile $ok -UseBasicParsing
"recuperacao -> $($r.StatusCode)"
```

Esperado: 400, 422, 502 e 504 retornam `OperationOutcome`; a requisição final retorna `200` com Bundle `collection`. Os headers `X-Simular-*` só funcionam com `lab.mock.simulacao-habilitada=true` (padrão do demo); em produção, defina `false`.

## Integração contínua e fluxo de branches

- **Fluxo de branches (`.github/workflows/validate-branch-flow.yml`):** aceita PRs `feature/*`, `fix/*`, `chore/*`, `docs/*`, `test/*`, `refactor/*`, `perf/* -> dev` e `dev -> main` (mesmo repositório).
- **CI (`.github/workflows/ci.yml`):** executa em `push` e `pull_request` para `dev` e `main`:
  1. `Estrutura do repositório`: falha se módulos obrigatórios (`fhirsus/pom.xml`, `frontend/package.json`, `frontend/package-lock.json` versionado) ou scripts obrigatórios (`typecheck`, `lint`, `test:ci`/`test` sem watch, `build`) estiverem ausentes.
  2. `Backend (fhirsus)`: executa `mvn --batch-mode --no-transfer-progress verify` em Java 17 e publica resumo Surefire no Job Summary.
  3. `Frontend`: executa `npm ci`, `typecheck`, `lint`, `test:ci` (com relatório JUnit sem watch) e `build` em Node 24, publicando resumo no Job Summary.
