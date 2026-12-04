# ES-FHIR-SUS

Plataforma de interoperabilidade clínica em **HL7 FHIR R4** composta por dois módulos:

- `fhirsus/`: backend Java 17 / Spring Boot 4.0.10 (API Gateway clínico, motor de conversão, validação HAPI FHIR R4, persistência de configurações e mock de laboratório).
- `frontend/`: interface React 19 + TypeScript + Vite para edição, validação e importação/exportação de regras de mapeamento.

## Versões de referência (alinhadas à CI)

- **Java:** 17 (OpenJDK / Temurin)
- **Node.js:** 24 LTS (compatível com `>=20.19.0 <25.0.0`; Node 25+ falha no Vitest sem `--localstorage-file`)
- **Maven:** 3.10+ (ou wrapper `fhirsus/mvnw`)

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

## Execução local ponta a ponta

### 1. Banco de dados PostgreSQL

Crie o banco `fhirsus` e o usuário correspondente antes de subir o Gateway (as tabelas `config_versao` e `auditoria_mapeamento` são criadas automaticamente pelo Flyway na inicialização):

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
./mvnw spring-boot:run
```

**Windows (PowerShell):**
```powershell
cd fhirsus
$env:DB_URL="jdbc:postgresql://localhost:5432/fhirsus"
$env:DB_USER="fhirsus"
$env:DB_PASSWORD="fhirsus"
.\mvnw.cmd spring-boot:run
```

> **Variáveis opcionais do cliente de laboratório:** `lab.client.base-url` (padrão `http://localhost:8080/mock/lab`) e `lab.client.timeout-ms` (padrão `5000`, máximo permitido `30000`).

### 3. Carga da configuração de mapeamento ativa (antes da 1ª requisição)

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
3. **Fluxo clínico síncrono.** Da raiz do repositório, envie o `ServiceRequest` sintético do MVP a `POST /api/v1/clinical/requests`. O pedido usa o código LOINC `2345-7`, traduzido para `LAB-042` na chamada ao laboratório. A resposta esperada é `200 OK` com um `Bundle` `collection` contendo `DiagnosticReport` e `Observation` com o código LOINC `2345-7`.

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

## Integração contínua e fluxo de branches

- **Fluxo de branches (`.github/workflows/validate-branch-flow.yml`):** aceita PRs `feature/*`, `fix/*`, `chore/*`, `docs/*`, `test/*`, `refactor/*`, `perf/* -> dev` e `dev -> main` (mesmo repositório).
- **CI (`.github/workflows/ci.yml`):** executa em `push` e `pull_request` para `dev` e `main`:
  1. `Estrutura do repositório`: falha se módulos obrigatórios (`fhirsus/pom.xml`, `frontend/package.json`, `frontend/package-lock.json` versionado) ou scripts obrigatórios (`typecheck`, `lint`, `test:ci`/`test` sem watch, `build`) estiverem ausentes.
  2. `Backend (fhirsus)`: executa `mvn --batch-mode --no-transfer-progress verify` em Java 17 e publica resumo Surefire no Job Summary.
  3. `Frontend`: executa `npm ci`, `typecheck`, `lint`, `test:ci` (com relatório JUnit sem watch) e `build` em Node 24, publicando resumo no Job Summary.
