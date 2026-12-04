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
| `ADMINISTRADOR` | `/api/config/**`, `/api/auth/me`, `/api/auditoria`, `/api/auditoria/transmissoes` e `/api/usuarios/**` |
| `EDITOR` | `/api/config/**` e `/api/auth/me` (sem auditoria) |

### Rotas protegidas x públicas

| Rota | Proteção |
| :--- | :--- |
| `POST /api/config`, `POST /api/config/validar`, `POST /api/config/testar`, `POST /api/config/versoes/{versao}/reativar` | Basic + CSRF (`ADMINISTRADOR` ou `EDITOR`) |
| `GET /api/config/ativa`, `GET /api/config/versoes` | Basic (`ADMINISTRADOR` ou `EDITOR`) |
| `GET /api/auditoria` | Basic (somente `ADMINISTRADOR`) |
| `GET /api/auditoria/transmissoes` | Basic (somente `ADMINISTRADOR`; histórico paginado) |
| `GET/POST /api/usuarios`, `PATCH /api/usuarios/{id}/desativar` | Basic (somente `ADMINISTRADOR`); escrita exige CSRF |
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

1. `GET /api/auth/me` com Basic — o corpo traz `usuario` e `papel`; a resposta traz o header `X-XSRF-TOKEN` e o cookie `XSRF-TOKEN`.
2. Repetir esse mesmo valor no header `X-XSRF-TOKEN` em todo `POST`, junto com o cookie e o Basic.

Respostas de erro seguem `OperationOutcome` (`application/fhir+json`): sem credencial, `401` com `issue[0].code = "login"` e `WWW-Authenticate: Basic realm="FHIR SUS+"` (o desafio é omitido quando a requisição envia `X-Requested-With: XMLHttpRequest`, para não abrir o popup nativo do navegador); sem CSRF válido, `403` com `issue[0].code = "forbidden"`.

## Execução e verificação local

### Backend (`fhirsus/`)

```bash
cd fhirsus
mvn --batch-mode --no-transfer-progress clean verify
```

### Frontend (`frontend/`)

```bash
cd frontend
npm ci
npm run check
```

O comando `npm run check` executa em sequência sem watch mode: `typecheck`, `lint`, `test:ci` e `build`.

## Mapeamentos sintéticos

- O [MVP](fhirsus/src/main/resources/mapeamento-mvp-sintetico.json) é a configuração padrão do P4. A interface carrega o mesmo arquivo e oferece [exemplos FHIR e legados](fhirsus/src/main/resources/exemplos-mapeamento-mvp.json) para os oito recursos. O mapeamento inclui LOINC, terminologias HL7, transformações, expressões JSONata e obrigatoriedade condicional.
- O [P3 legado](fhirsus/src/test/resources/fixtures/mapeamento-p3-legado.json) e a [Demo anterior](fhirsus/src/test/resources/fixtures/mapeamento-demo-sintetico.json) são fixtures de regressão do backend.

## Execução com Docker Compose

Na raiz do repositório, o arquivo `docker-compose.yml` orquestra PostgreSQL 18 (`db`), backend Spring Boot (`backend`, porta `8080`) e frontend Nginx (`frontend`, porta `5173`, com proxy `/api/` para `backend:8080`).

1. Copie `.env.example` para `.env` (não versionado) ou exporte as variáveis no shell, definindo `FHIRSUS_DEMO_ADMIN_PASSWORD` e `FHIRSUS_DEMO_EDITOR_PASSWORD` para criar as contas `administrador` e `editor` no primeiro boot (com a tabela `usuario` vazia):

```bash
cp .env.example .env
docker compose up --build
```

2. Acesse a interface em `http://localhost:5173` e a verificação de saúde do backend em `http://localhost:8080/actuator/health`.

## Execução local ponta a ponta

> Os comandos abaixo assumem a **raiz do repositório** como diretório atual, exceto quando indicarem `cd`.

### 1. Banco de dados PostgreSQL

Crie o banco `fhirsus` e o usuário correspondente antes de subir o Gateway. O Flyway aplica V1 a V5 no PostgreSQL, criando as tabelas de configuração, usuários e auditoria de transmissões e as proteções de auditoria:

```sql
CREATE USER fhirsus WITH PASSWORD 'fhirsus';
CREATE DATABASE fhirsus OWNER fhirsus;
```

### 2. Variáveis de ambiente e subida do Gateway + laboratório simulado

O laboratório simulado (`POST /mock/lab/pedidos`) sobe **embutido no próprio processo do Gateway**, na mesma porta `8080`.

Em um banco local novo, defina `FHIRSUS_DEMO_ADMIN_PASSWORD` e `FHIRSUS_DEMO_EDITOR_PASSWORD` com suas senhas de demonstração antes de iniciar o Gateway. Na primeira execução com a tabela de usuários vazia, o backend cria as contas `administrador` e `editor` a partir dessas variáveis.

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

Na raiz do repositório, autentique-se em `/api/auth/me` para obter o cookie e o token CSRF, depois ative `fhirsus/src/main/resources/mapeamento-mvp-sintetico.json`. Use a credencial da conta `administrador` para incluir a consulta de auditoria.

**Linux / macOS (bash):**
```bash
api='http://localhost:8080'
read -rs -p 'Senha local do administrador: ' senha
printf '\n'
cookies=$(mktemp)
csrf=$(curl -fsS -u "administrador:$senha" -c "$cookies" -D - -o /dev/null "$api/api/auth/me" \
  | awk 'tolower($1) == "x-xsrf-token:" { gsub(/\r/, "", $2); print $2 }')

curl -fsS -u "administrador:$senha" -b "$cookies" -X POST "$api/api/config" \
  -H "X-XSRF-TOKEN: $csrf" \
  -H "Content-Type: application/json" \
  --data-binary "@./fhirsus/src/main/resources/mapeamento-mvp-sintetico.json"

curl -fsS -u "administrador:$senha" "$api/api/config/ativa"
curl -fsS -u "administrador:$senha" "$api/api/auditoria"
rm -f "$cookies"
unset senha csrf
```

**Windows (PowerShell 7):**
```powershell
$api = 'http://localhost:8080'
$auth = @{
    Authentication = 'Basic'
    Credential = (Get-Credential -UserName 'administrador' -Message 'Senha local do administrador')
    AllowUnencryptedAuthentication = $true
}
$login = Invoke-WebRequest @auth -Uri "$api/api/auth/me" -SessionVariable sessao
$csrf = @{ 'X-XSRF-TOKEN' = ($login.Headers['X-XSRF-TOKEN'] | Select-Object -First 1) }

Invoke-RestMethod @auth -WebSession $sessao -Headers $csrf -Method Post `
    -Uri "$api/api/config" -ContentType 'application/json' `
    -InFile '.\fhirsus\src\main\resources\mapeamento-mvp-sintetico.json'
Invoke-RestMethod @auth -Uri "$api/api/config/ativa"
Invoke-RestMethod @auth -Uri "$api/api/auditoria"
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
   Entre como `administrador` para consultar o painel de auditoria; `editor` pode editar e salvar configurações, mas não acessar a auditoria.
3. **Fluxo clínico síncrono.** Da raiz do repositório, envie o `ServiceRequest` sintético do MVP a `POST /api/v1/clinical/requests`. O pedido usa o código LOINC `2345-7`, traduzido para `LAB-042` na chamada ao laboratório. A resposta esperada é `200 OK` com um `Bundle` `collection` contendo `DiagnosticReport` e `Observation` com o código LOINC `2345-7`.
4. **Troca de versão / V3 / auditoria:** salvar três configurações válidas e conferir `/api/config/versoes`, `/api/config/ativa` e `/api/auditoria` (passo 6).
5. **Erros e recuperação:** reproduzir 400/415/422/502/504 e confirmar que o pedido válido seguinte retorna `200` (passo 7).

**Linux / macOS (bash):**
```bash
node -p "JSON.stringify(require('./fhirsus/src/main/resources/exemplos-mapeamento-mvp.json').ServiceRequest.fhir)" \
  | curl -fsS -X POST "http://localhost:8080/api/v1/clinical/requests" \
      -H "Content-Type: application/fhir+json" --data-binary @-
```

**Windows (PowerShell):**
```powershell
$exemplos = Get-Content '.\fhirsus\src\main\resources\exemplos-mapeamento-mvp.json' -Raw | ConvertFrom-Json
Invoke-RestMethod -Method Post -Uri 'http://localhost:8080/api/v1/clinical/requests' `
    -ContentType 'application/fhir+json' -Body ($exemplos.ServiceRequest.fhir | ConvertTo-Json -Depth 10)
```

### 6. Flyway V1 a V5, troca de versão e auditoria

As migrações são aplicadas pelo Flyway na subida do Gateway:

| Migração | Efeito |
| :--- | :--- |
| `V1__config_e_auditoria.sql` | Cria `config_versao` e `auditoria_mapeamento`. |
| `V2__trava_ativacao_config.sql` | Cria a trava de ativação atômica (`config_ativacao`). |
| `V3__usuarios.sql` | Cria `usuario` (login, senha hash BCrypt, papel, ativo). |
| `V4__auditoria_transmissao.sql` | Cria `auditoria_transmissao` para registrar o desfecho das requisições clínicas. |
| `V5__proteger_auditoria.sql` | Protege registros de auditoria e cria a rotina de descarte no PostgreSQL. |

Para conferir no PostgreSQL (`psql -U fhirsus -d fhirsus`):

```sql
SELECT installed_rank, version, description, success
FROM flyway_schema_history
ORDER BY installed_rank;
```

#### Troca de versão (3 configurações)

Cada `POST /api/config` (com autenticação + CSRF) salva uma **nova versão**, marca-a como ativa e desativa a anterior. Em banco novo, o passo 3 cria a v1. Gere dois arquivos com valores diferentes para `origem` e salve-os como v2 e v3. Para voltar a uma configuração histórica, use `POST /api/config/versoes/1/reativar` com Basic, cookie e CSRF: a v1 volta a ficar ativa **sem criar v4**, e a auditoria registra a transição `3→1`.

**Linux / macOS (bash):**
```bash
read -rs -p 'Senha local do administrador: ' senha; printf '\n'
api='http://localhost:8080'
cookies=$(mktemp)
csrf=$(curl -fsS -u "administrador:$senha" -c "$cookies" -D - -o /dev/null "$api/api/auth/me" \
  | awk 'tolower($1) == "x-xsrf-token:" { gsub(/\r/, "", $2); print $2 }')
base='./fhirsus/src/main/resources/mapeamento-mvp-sintetico.json'
sed 's/"CLINICA_DEMO"/"CLINICA_DEMO_V2"/' "$base" > /tmp/api03-v2.json
sed 's/"CLINICA_DEMO"/"CLINICA_DEMO_V3"/' "$base" > /tmp/api03-v3.json
for arquivo in /tmp/api03-v2.json /tmp/api03-v3.json; do
  curl -fsS -u "administrador:$senha" -b "$cookies" -H "X-XSRF-TOKEN: $csrf" \
    -H 'Content-Type: application/json' --data-binary "@$arquivo" "$api/api/config"
done
curl -fsS -u "administrador:$senha" "$api/api/config/versoes"
curl -fsS -u "administrador:$senha" "$api/api/config/ativa"
curl -fsS -u "administrador:$senha" "$api/api/auditoria"
curl -fsS -u "administrador:$senha" -b "$cookies" -H "X-XSRF-TOKEN: $csrf" \
  -X POST "$api/api/config/versoes/1/reativar"
curl -fsS -u "administrador:$senha" "$api/api/config/ativa"
rm -f "$cookies" /tmp/api03-v2.json /tmp/api03-v3.json
unset senha csrf
```

**Windows (PowerShell 7):** repita o passo 3 para obter `$auth`, `$csrf` e `$sessao` e então:

```powershell
$base = Get-Content '.\fhirsus\src\main\resources\mapeamento-mvp-sintetico.json' -Raw
foreach ($n in 2, 3) {
    $arquivo = Join-Path $env:TEMP "api03-v$n.json"
    $base.Replace('"CLINICA_DEMO"', '"CLINICA_DEMO_V' + $n + '"') | Set-Content -Path $arquivo -Encoding utf8
    Invoke-RestMethod @auth -WebSession $sessao -Headers $csrf -Method Post `
        -Uri "$api/api/config" -ContentType 'application/json' -InFile $arquivo
    Remove-Item -LiteralPath $arquivo
}
Invoke-RestMethod @auth -Uri "$api/api/config/versoes"
Invoke-RestMethod @auth -Uri "$api/api/config/ativa"
Invoke-RestMethod @auth -Uri "$api/api/auditoria"
Invoke-RestMethod @auth -WebSession $sessao -Headers $csrf -Method Post -Uri "$api/api/config/versoes/1/reativar"
Invoke-RestMethod @auth -Uri "$api/api/config/ativa"
```

Resultado esperado: antes da reativação, `/api/config/ativa` aponta para v3; depois, para v1. `/api/config/versoes` mantém três versões, e `/api/auditoria` registra cada ativação com `versaoAtual`, `versaoAnterior` e `responsavel`.

### 7. Cenários de erro e recuperação (API-03)

Todos os cenários abaixo devem terminar com uma requisição clínica **válida** retornando `200`, provando recuperação do Gateway.

**Linux / macOS (bash):**
```bash
BASE="http://localhost:8080"
node -p "JSON.stringify(require('./fhirsus/src/main/resources/exemplos-mapeamento-mvp.json').ServiceRequest.fhir)" > /tmp/api03-ok.json
OK=/tmp/api03-ok.json

# 400 - payload vazio
curl -s -o /tmp/r400.json -w "400 -> %{http_code}\n" -X POST "$BASE/api/v1/clinical/requests" \
  -H "Content-Type: application/fhir+json" -d '{}'

# 422 - código de exame sem equivalência no mapa
sed 's/2345-7/9999-9/' "$OK" > /tmp/api03-422.json
curl -s -o /tmp/r422.json -w "422 -> %{http_code}\n" -X POST "$BASE/api/v1/clinical/requests" \
  -H "Content-Type: application/fhir+json" --data-binary "@/tmp/api03-422.json"

# 422 - ServiceRequest sem código
node -e "const p=require('./fhirsus/src/main/resources/exemplos-mapeamento-mvp.json').ServiceRequest.fhir; delete p.code; console.log(JSON.stringify(p))" > /tmp/api03-sem-codigo.json
curl -s -o /tmp/r422-sem-codigo.json -w "422 sem codigo -> %{http_code}\n" -X POST "$BASE/api/v1/clinical/requests" \
  -H "Content-Type: application/fhir+json" --data-binary '@/tmp/api03-sem-codigo.json'

# 415 - Content-Type não suportado
curl -s -o /tmp/r415.json -w "415 -> %{http_code}\n" -X POST "$BASE/api/v1/clinical/requests" \
  -H "Content-Type: text/plain" --data-binary "@$OK"

# recuperação
curl -s -o /tmp/r200.json -w "recuperacao -> %{http_code}\n" -X POST "$BASE/api/v1/clinical/requests" \
  -H "Content-Type: application/fhir+json" --data-binary "@$OK"
rm -f /tmp/api03-ok.json /tmp/api03-422.json /tmp/api03-sem-codigo.json
```

**Windows (PowerShell):**
```powershell
$base = "http://localhost:8080"
$exemplos = Get-Content '.\fhirsus\src\main\resources\exemplos-mapeamento-mvp.json' -Raw | ConvertFrom-Json
$ok = $exemplos.ServiceRequest.fhir | ConvertTo-Json -Depth 20

# 400 - payload vazio
try { Invoke-WebRequest -Method Post -Uri "$base/api/v1/clinical/requests" -ContentType "application/fhir+json" -Body "{}" -UseBasicParsing } catch { "400 -> $([int]$_.Exception.Response.StatusCode)" }

# 422 - codigo de exame sem equivalencia no mapa
$pedido422 = $ok.Replace('2345-7', '9999-9')
try { Invoke-WebRequest -Method Post -Uri "$base/api/v1/clinical/requests" -ContentType "application/fhir+json" -Body $pedido422 -UseBasicParsing } catch { "422 -> $([int]$_.Exception.Response.StatusCode)" }

# 422 - ServiceRequest sem código
$semCodigo = $ok | ConvertFrom-Json
$semCodigo.PSObject.Properties.Remove('code')
try { Invoke-WebRequest -Method Post -Uri "$base/api/v1/clinical/requests" -ContentType "application/fhir+json" -Body ($semCodigo | ConvertTo-Json -Depth 20) } catch { "422 sem codigo -> $([int]$_.Exception.Response.StatusCode)" }

# 415 - Content-Type não suportado
try { Invoke-WebRequest -Method Post -Uri "$base/api/v1/clinical/requests" -ContentType "text/plain" -Body $ok } catch { "415 -> $([int]$_.Exception.Response.StatusCode)" }

# recuperação
$r = Invoke-WebRequest -Method Post -Uri "$base/api/v1/clinical/requests" -ContentType "application/fhir+json" -Body $ok
"recuperacao -> $($r.StatusCode)"
```

**Falha do laboratório (`502`):** `deveResponderComErroQuandoLaboratorioFalharEProcessarProximoPedido` envia o pedido clínico a um laboratório de teste que responde `500`. O Gateway devolve `502` com `OperationOutcome`; após restaurar o laboratório, o pedido seguinte retorna `200`.

**Timeout do laboratório (`504`):** `deveRecuperarCom200AposTimeoutDoLaboratorio` configura um timeout de `200 ms` e um laboratório de teste que demora `700 ms`. O Gateway devolve `504` com `OperationOutcome`; o pedido válido seguinte retorna `200`.

Execute os dois cenários HTTP a partir da pasta `fhirsus`:

```bash
mvn -o -B -q '-Dtest=FluxoClinicoIntegracaoTest' test
```

Esperado no contrato clínico: `400`, `415`, `422`, `502` e `504` retornam `OperationOutcome`; após a falha, um pedido válido retorna `200` com Bundle `collection`. Os comandos manuais acima exercitam diretamente `400`, `415`, `422` e `200`; os testes HTTP exercitam `502`, `504` e a recuperação. A rota clínica ignora headers de simulação; `X-Mock-*` pertence somente a `/mock/lab/pedidos`.

O [roteiro de validação em ambiente limpo](docs/validacao/ROTEIRO.md) reúne pré-requisitos, preparação do banco, verificações e critérios de aceite. Registre as saídas reais e o SHA somente após executar o roteiro no candidato escolhido.

## Integração contínua e fluxo de branches

- **Fluxo de branches (`.github/workflows/validate-branch-flow.yml`):** aceita PRs `feature/*`, `fix/*`, `chore/*`, `docs/*`, `test/*`, `refactor/*`, `perf/* -> dev` e `dev -> main` (mesmo repositório).
- **CI (`.github/workflows/ci.yml`):** executa em `push` e `pull_request` para `dev` e `main`:
  1. `Estrutura do repositório`: falha se módulos obrigatórios (`fhirsus/pom.xml`, `frontend/package.json`, `frontend/package-lock.json` versionado) ou scripts obrigatórios (`typecheck`, `lint`, `test:ci`/`test` sem watch, `build`) estiverem ausentes.
  2. `Backend (fhirsus)`: executa `mvn --batch-mode --no-transfer-progress verify` em Java 17 e publica resumo Surefire no Job Summary.
  3. `Frontend`: executa `npm ci`, `typecheck`, `lint`, `test:ci` (com relatório JUnit sem watch) e `build` em Node 24, publicando resumo no Job Summary.
