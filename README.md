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

- [P3](fhirsus/src/main/resources/mapeamento-p3-sintetico.json) é a configuração inicial do fluxo com o laboratório simulado. Os testes do backend usam o mesmo recurso no classpath, e o teste de contrato do frontend verifica a paridade com a configuração inicial da interface.
- [Demo](fhirsus/src/main/resources/mapeamento-demo-sintetico.json) é um exemplo para demonstração com códigos clínicos sintéticos, como `EXAME-001`, e passagem direta da data de `Specimen`.
- [MVP](fhirsus/src/test/resources/fixtures/mapeamento-mvp-sintetico.json) é a fixture de conversão dos testes do backend e do frontend. Ela usa códigos LOINC e transformações de data em `Specimen` junto aos [payloads esperados](fhirsus/src/test/resources/fixtures/exemplos-mapeamento-mvp.json).

## Execução local ponta a ponta

### 1. Banco de dados PostgreSQL

Crie o banco `fhirsus` e o usuário correspondente antes de subir o Gateway (as tabelas `config_versao` e `auditoria_mapeamento` são criadas automaticamente pelo Flyway na inicialização):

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

Com o Gateway respondendo em `http://localhost:8080`, carregue e ative a configuração sintética inicial (`fhirsus/src/main/resources/mapeamento-p3-sintetico.json`):

**Linux / macOS (bash):**
```bash
curl -fsS -X POST "http://localhost:8080/api/config" \
  -H "Content-Type: application/json" \
  --data-binary "@./fhirsus/src/main/resources/mapeamento-p3-sintetico.json"

curl -fsS "http://localhost:8080/api/config/ativa"
curl -fsS "http://localhost:8080/api/auditoria"
```

**Windows (PowerShell):**
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:8080/api/config" -ContentType "application/json" -InFile ".\fhirsus\src\main\resources\mapeamento-p3-sintetico.json"
Invoke-RestMethod -Method Get -Uri "http://localhost:8080/api/config/ativa"
Invoke-RestMethod -Method Get -Uri "http://localhost:8080/api/auditoria"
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
3. **Fluxo clínico síncrono (`POST http://localhost:8080/api/v1/clinical/requests`):** enviar o payload de exemplo `fhirsus/src/test/resources/fixtures/solicitacao-bundle-entrada.json` com `Content-Type: application/fhir+json` e confirmar retorno `200 OK` com `Bundle` `collection` (`DiagnosticReport` + `Observation`).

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

## Integração contínua e fluxo de branches

- **Fluxo de branches (`.github/workflows/validate-branch-flow.yml`):** aceita PRs `feature/*`, `fix/*`, `chore/*`, `docs/*`, `test/*`, `refactor/*`, `perf/* -> dev` e `dev -> main` (mesmo repositório).
- **CI (`.github/workflows/ci.yml`):** executa em `push` e `pull_request` para `dev` e `main`:
  1. `Estrutura do repositório`: falha se módulos obrigatórios (`fhirsus/pom.xml`, `frontend/package.json`, `frontend/package-lock.json` versionado) ou scripts obrigatórios (`typecheck`, `lint`, `test:ci`/`test` sem watch, `build`) estiverem ausentes.
  2. `Backend (fhirsus)`: executa `mvn --batch-mode --no-transfer-progress verify` em Java 17 e publica resumo Surefire no Job Summary.
  3. `Frontend`: executa `npm ci`, `typecheck`, `lint`, `test:ci` (com relatório JUnit sem watch) e `build` em Node 24, publicando resumo no Job Summary.
