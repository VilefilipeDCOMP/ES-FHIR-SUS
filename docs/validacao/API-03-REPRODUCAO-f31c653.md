# Reprodução independente da API-03 (#98)

| Item | Registro |
| --- | --- |
| Executor | Codex (OpenAI) |
| Data | 4 de dezembro de 2026, horário de Fortaleza (UTC−03) |
| Candidato | `origin/dev` em `f31c65345e6d8860028f7810b80f94c92a1ae555` |
| Resultado | **PASSOU** |
| Ambiente | Windows 11 x64, build 26200. Execução local em checkout destacado e cluster PostgreSQL recém-inicializado |
| Ferramentas | PowerShell 7.6.9, Git 2.46.0.windows.1, Temurin Java 17.0.21.1+2, Maven 3.10.1, PostgreSQL e psql 18.6, Node.js 24.11.1, npm 11.6.2 |
| Navegador | Microsoft Edge 158.0.4370.45 em modo headless, Playwright 1.65.2 |

## Ambiente e comandos

O `git fetch origin --prune` confirmou o SHA na `origin/dev` e a presença da branch de evidências original. O checkout em `HEAD` destacado tinha o SHA completo e passou por `git status --short --branch` sem alterações antes e depois do ensaio. O daemon do Docker Desktop estava inativo. Foram usadas portas distintas das ocupadas no host, todas em loopback.

- PostgreSQL em `127.0.0.1:55432`. `initdb -D <pgdata> -U postgres -A scram-sha-256 --pwfile=<arquivo-temporário> --encoding=UTF8 --locale=C`, seguido de `pg_ctl -D <pgdata> -l <log> -o '-h 127.0.0.1 -p 55432' -w start`. Foram criados o papel e o banco `fhirsus_api03` com `CREATE USER` e `createdb -w -h 127.0.0.1 -p 55432 -U postgres -O fhirsus_api03 fhirsus_api03`. A primeira consulta a `config_versao` encontrou zero registros.
- Gateway em `127.0.0.1:18080`. Na pasta `fhirsus`, `mvn -o -B spring-boot:run` com `DB_URL=jdbc:postgresql://127.0.0.1:55432/fhirsus_api03`, `DB_USER=fhirsus_api03`, `SERVER_ADDRESS=127.0.0.1`, `SERVER_PORT=18080` e `LAB_CLIENT_BASE_URL=http://127.0.0.1:18080/mock/lab`. As senhas temporárias foram fornecidas ao processo pelas variáveis do roteiro.
- Consultas SQL por `psql -X -w -At -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 55432 -U fhirsus_api03 -d fhirsus_api03 -c <consulta>`. Requisições do roteiro executadas com `Invoke-WebRequest -SkipHttpErrorCheck -TimeoutSec 45`. A leitura do Actuator e de respostas FHIR em `byte[]` usou decodificação UTF-8.
- Suíte clínica em `fhirsus` com `mvn -o -B '-Dtest=FluxoClinicoIntegracaoTest' test`. Em `frontend`, `npm ci --prefer-offline --no-audit --no-fund` e `npm run check`. O servidor Vite foi iniciado pela API `createServer` em `http://127.0.0.1:15173`, com proxy `/api` para o Gateway isolado.

## Flyway V1–V5 e triggers

O Flyway registrou esquema vazio antes da migração e aplicou as cinco versões. A consulta a `flyway_schema_history` retornou estas linhas, em ordem de instalação.

```text
1|1|config e auditoria|t
2|2|trava ativacao config|t
3|3|usuarios|t
4|4|auditoria transmissao|t
5|5|proteger auditoria|t
```

As seis tabelas esperadas estavam presentes. A consulta a `pg_trigger` para as duas tabelas de auditoria retornou um trigger em cada uma. A consulta a `usuario` confirmou as duas contas demo ativas.

```text
auditoria_mapeamento|proteger_auditoria_mapeamento
auditoria_transmissao|proteger_auditoria_transmissao
administrador|ADMINISTRADOR|t
editor|EDITOR|t
```

## Saúde, Basic, CSRF e papéis

| Verificação | Resposta observada |
| --- | --- |
| `GET /api/v1/health` | `200`, `status=UP` |
| `GET /actuator/health` | `200`, `status=UP`, componente `db=UP` |
| `GET /api/config/ativa` sem Basic | `401`, `OperationOutcome` com `issue.code=login` |
| `GET /api/auth/me` com Basic | `200` para as duas identidades. Cookie `XSRF-TOKEN` e header `X-XSRF-TOKEN` presentes na sessão do administrador |
| `POST /api/config` com Basic sem header CSRF | `403`, `OperationOutcome` com `issue.code=forbidden` |
| `POST /api/config` com Basic, cookie e header CSRF | `201` para v1, ativa e validada |
| `GET /api/auditoria`, `GET /api/auditoria/transmissoes`, `GET /api/usuarios` | Administrador `200`. Editor `403` com `OperationOutcome` e `issue.code=forbidden` |

## Versões e auditoria de mapeamento

Três `POST /api/config` retornaram `201`, usando `mapeamento-mvp-sintetico.json` e duas cópias com a constante `CLINICA_DEMO` alterada para `CLINICA_DEMO_V2` e `CLINICA_DEMO_V3`. Após cada POST, `GET /api/config/ativa` confirmou a versão recém-criada. Antes da reativação, `GET /api/config/versoes` retornou `[{"versao":3,"ativa":true},{"versao":2,"ativa":false},{"versao":1,"ativa":false}]`.

`POST /api/config/versoes/1/reativar` retornou `200`. O histórico continuou com três versões e a v1 ficou como única ativa. Em ordem cronológica, a trilha registrou `null→1`, `1→2`, `2→3` e `3→1`, todas com `responsavel=administrador`.

## Fluxo clínico e auditoria de transmissões

Os POSTs para `/api/v1/clinical/requests` foram feitos com a v1 ativa. O pedido sintético veio de `ServiceRequest.fhir` em `exemplos-mapeamento-mvp.json`.

| Pedido | HTTP | Corpo resumido | `X-Correlation-Id` |
| --- | --- | --- | --- |
| Pedido válido com LOINC `2345-7` | `200` | Bundle `collection` com `DiagnosticReport` e `Observation` | `a4a60e80-d3b4-4837-bbec-b1ae945b7aa2` |
| Corpo `{}` | `400` | `OperationOutcome`, `structure` | `71341a9f-4628-456f-87cd-ed85ccf6a3fa` |
| LOINC alterado para `9999-9` | `422` | `OperationOutcome`, `not-supported`, `CODIGO_SEM_EQUIVALENCIA` | `275dd756-b2cd-4a2a-a102-e5ae6c0bf477` |
| Campo `code` removido | `422` | `OperationOutcome`, `required` | `4756840f-e92f-43ef-b6d3-f820a8c7cfd8` |
| `Content-Type: text/plain` | `415` | `OperationOutcome`, `not-supported` | Ausente |
| Novo pedido válido | `200` | Bundle `collection` com `DiagnosticReport` e `Observation` | `b6d7ca68-47a7-42c6-9e9d-e308e99ebf6b` |

O administrador recebeu `200` em `/api/auditoria/transmissoes?page=0&size=20`, com `{"size":20,"number":0,"totalElements":5,"totalPages":1}`. Os cinco IDs da tabela coincidiram com os eventos e seus status. Os dois sucessos e a falha de equivalência registraram `versaoConfiguracao=1`. Os outros dois eventos registraram versão nula. O `415` ficou fora da trilha, como na execução original. O corpo paginado continha somente metadados. O editor recebeu `403`.

A suíte automatizada `FluxoClinicoIntegracaoTest` usou o laboratório de teste e H2 em memória. Passaram as asserções de `502` para falha e resposta não JSON do laboratório, `504` para timeout e `200` nos pedidos de recuperação previstos.

```text
Tests run: 6, Failures: 0, Errors: 0, Skipped: 0
BUILD SUCCESS
```

## Frontend

`npm run check` saiu com código zero após typecheck, lint, Vitest e build. O Vite emitiu aviso de bundle acima de 500 kB.

```text
Test Files  6 passed (6)
     Tests  144 passed (144)
vite v6.4.6 building for production...
✓ 68 modules transformed.
✓ built in 3.24s
```

- **Administrador** entrou com v1 ativa, carregou o exemplo FHIR de `ServiceRequest` e executou **Testar**. O Gateway respondeu `200` e a UI exibiu **Motor real**. Editou uma constante no rascunho, validou com `200` e salvou com `201` na v4. Importou e ativou outro mapeamento com `201` na v5, reativou v1 com `200` e consultou as duas auditorias e a gestão de contas com `200`.
- **Editor** entrou com v1 ativa, editou e validou o rascunho com `200`, reativou v2 e voltou para v1, com `200` em ambas as ações. O menu **Contas** estava ausente. As duas consultas pela opção **Auditoria** foram bloqueadas com `403` e a UI exibiu **Acesso negado pelo servidor**.
- As ativações adicionais da UI foram `1→4`, `4→5` e `5→1` pelo administrador, seguidas de `1→2` e `2→1` pelo editor. A v1 permaneceu como única ativa ao término.
- O console registrou `404` em `/favicon.ico` e os `403` esperados para o editor, incluindo duas chamadas a `/api/auditoria`. A primeira automação esperava um único `403` por rota e terminou nessa asserção, após concluir as ações da interface. Uma nova sessão confirmou os bloqueios por rota e identificou a origem do `404`. Não foram registrados erros de JavaScript nem falhas de transporte nas chamadas da API.

## Matriz e limpeza

| Cenário | Resultado |
| --- | --- |
| Flyway V1–V5, triggers e contas demo | **PASSOU** |
| Saúde do Gateway e Actuator | **PASSOU** |
| Basic e CSRF | **PASSOU** |
| Papéis de administrador e editor | **PASSOU** |
| v1→v2→v3 e reativação da v1 sem criar v4 | **PASSOU** |
| Fluxo clínico no PostgreSQL novo e recuperação | **PASSOU** |
| `FluxoClinicoIntegracaoTest` | **PASSOU** |
| Auditoria de transmissões e correlação por ID | **PASSOU** |
| `npm run check` | **PASSOU** |
| Interface no navegador por papel | **PASSOU** |

As divergências do roteiro foram de ambiente e automação, sem mudança no comportamento funcional esperado. Gateway e Vite foram interrompidos com Ctrl+C. O PostgreSQL foi encerrado com `pg_ctl -D <pgdata> -m fast -w stop`. As três portas do ensaio foram verificadas sem processos em escuta. O cluster, o checkout e as credenciais temporários do ensaio foram removidos. Nenhum projeto Compose foi criado.
