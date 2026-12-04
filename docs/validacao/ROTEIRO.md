# Roteiro de validação em ambiente limpo

Este roteiro é uma instrução de execução, sem resultados registrados. Executar no **SHA candidato final** após integrar as dependências combinadas para a API-03 (#96, #100/#110 e #132). Registrar somente resultados observados em `API-03-EVIDENCIAS-<sha>.md`, outro integrante deve repetir o roteiro para fechar o aceite.

## 1. Pré-requisitos e isolamento

- PowerShell 7, Git, Java 17, Maven 3.10+ ou wrapper, Node.js 24 LTS, npm e PostgreSQL acessível em `localhost:5432` (com `psql`).
- Portas `8080` e `5173` livres. Use somente dados sintéticos. O mock de laboratório roda no próprio Gateway.
- Credencial de superusuário PostgreSQL para criar banco e usuário. Ajuste as senhas locais antes de executar; não publique senhas no documento de evidências.

Na raiz do repositório, após o SHA final estar disponível:

```powershell
$sha = '<SHA_COMPLETO_DO_CANDIDATO>'
git worktree add --detach ..\api03-validacao $sha
Set-Location ..\api03-validacao
git rev-parse HEAD
git branch --show-current
java -version
mvn -version
node --version
npm --version
psql --version
```

Alternativa: `git clone <URL_DO_REPOSITORIO> api03-validacao`, seguido de `git checkout --detach <SHA_COMPLETO_DO_CANDIDATO>`. Confirme `git rev-parse HEAD` antes de qualquer teste. Registre também branch de origem, data, SO e versões das ferramentas.

## 2. PostgreSQL novo e Flyway

Execute com a conta administradora do PostgreSQL. O exemplo pressupõe que o usuário `fhirsus_api03` ainda não existe:

```powershell
psql -h localhost -U postgres -d postgres -c "CREATE USER fhirsus_api03 WITH PASSWORD 'senha-local-api03'"
psql -h localhost -U postgres -d postgres -c 'CREATE DATABASE fhirsus_api03 OWNER fhirsus_api03'
```

Em um **terminal separado**, na pasta do worktree, inicie o Gateway:

```powershell
Set-Location .\fhirsus
$env:JAVA_HOME = '<CAMINHO_DO_JDK_17>'
$env:DB_URL = 'jdbc:postgresql://localhost:5432/fhirsus_api03'
$env:DB_USER = 'fhirsus_api03'
$env:DB_PASSWORD = 'senha-local-api03'
$env:FHIRSUS_DEMO_ADMIN_PASSWORD = 'senha-admin-local'
$env:FHIRSUS_DEMO_EDITOR_PASSWORD = 'senha-editor-local'
.\mvnw.cmd spring-boot:run
```

Espere a inicialização. As variáveis de demo só criam `administrador` e `editor` quando **ambas** estão definidas e a tabela `usuario` está vazia. Confira as migrações V1, V2 e V3 e as contas sem exibir hashes de senha:

```powershell
psql -h localhost -U fhirsus_api03 -d fhirsus_api03 -c 'SELECT installed_rank, version, description, success FROM flyway_schema_history ORDER BY installed_rank'
psql -h localhost -U fhirsus_api03 -d fhirsus_api03 -c 'SELECT login, papel, ativo FROM usuario ORDER BY login'
```

Esperado: três migrações bem-sucedidas, tabelas `config_versao`, `auditoria_mapeamento`, `config_ativacao` e `usuario`, e duas contas ativas. V1 cria configuração e auditoria; V2 serializa a ativação; V3 cria usuários.

## 3. Gateway, autenticação e configuração ativa

Em **outro terminal PowerShell 7**, na raiz do worktree:

```powershell
$api = 'http://localhost:8080'
(Invoke-WebRequest -Uri "$api/api/v1/health").StatusCode
(Invoke-WebRequest -Uri "$api/actuator/health").Content

$semCredencial = Invoke-WebRequest -Uri "$api/api/config/ativa" -SkipHttpErrorCheck
"sem credencial: $($semCredencial.StatusCode) $($semCredencial.Content)"

$admin = @{
    Authentication = 'Basic'
    Credential = (Get-Credential -UserName 'administrador' -Message 'Senha local do administrador')
    AllowUnencryptedAuthentication = $true
}
$editor = @{
    Authentication = 'Basic'
    Credential = (Get-Credential -UserName 'editor' -Message 'Senha local do editor')
    AllowUnencryptedAuthentication = $true
}
$login = Invoke-WebRequest @admin -Uri "$api/api/auth/me" -SessionVariable sessao
$login.Content
$csrf = @{ 'X-XSRF-TOKEN' = ($login.Headers['X-XSRF-TOKEN'] | Select-Object -First 1) }
$cookie = $sessao.Cookies.GetCookies($api)['XSRF-TOKEN']
"cookie XSRF-TOKEN presente: $($null -ne $cookie)"

$semCsrf = Invoke-WebRequest @admin -WebSession $sessao -Method Post -Uri "$api/api/config" `
    -ContentType 'application/json' -InFile '.\fhirsus\src\main\resources\mapeamento-mvp-sintetico.json' -SkipHttpErrorCheck
"sem CSRF: $($semCsrf.StatusCode) $($semCsrf.Content)"

$v1 = Invoke-WebRequest @admin -WebSession $sessao -Headers $csrf -Method Post -Uri "$api/api/config" `
    -ContentType 'application/json' -InFile '.\fhirsus\src\main\resources\mapeamento-mvp-sintetico.json'
"v1: $($v1.StatusCode) $($v1.Content)"
(Invoke-WebRequest @admin -Uri "$api/api/config/ativa").Content

$auditoriaEditor = Invoke-WebRequest @editor -Uri "$api/api/auditoria" -SkipHttpErrorCheck
"editor na auditoria: $($auditoriaEditor.StatusCode) $($auditoriaEditor.Content)"
```

Esperado: saúde `200`/`UP`; ausência de Basic `401` com `OperationOutcome` (`login`); `/api/auth/me` com `usuario` e `papel`, cookie `XSRF-TOKEN` e header `X-XSRF-TOKEN`; POST sem CSRF `403` com `OperationOutcome` (`forbidden`); POST com CSRF `201` e versão 1 ativa; editor na auditoria `403`. Basic é enviado em cada requisição protegida. A rota clínica e o mock são públicos.

## 4. Troca de versão e auditoria

Execute após a v1. As duas cópias mantêm o mapeamento válido e alteram a constante `origem`; cada POST cria uma versão distinta:

```powershell
$base = Get-Content '.\fhirsus\src\main\resources\mapeamento-mvp-sintetico.json' -Raw
foreach ($n in 2, 3) {
    $arquivo = Join-Path $env:TEMP "api03-v$n.json"
    $base.Replace('"CLINICA_DEMO"', '"CLINICA_DEMO_V' + $n + '"') | Set-Content -Path $arquivo -Encoding utf8
    $resposta = Invoke-WebRequest @admin -WebSession $sessao -Headers $csrf -Method Post `
        -Uri "$api/api/config" -ContentType 'application/json' -InFile $arquivo
    "v$n`: $($resposta.StatusCode) $($resposta.Content)"
    Remove-Item -LiteralPath $arquivo
}
(Invoke-WebRequest @admin -Uri "$api/api/config/versoes").Content
(Invoke-WebRequest @admin -Uri "$api/api/config/ativa").Content
(Invoke-WebRequest @admin -Uri "$api/api/auditoria").Content
```

Esperado: versões 3, 2, 1 em ordem decrescente; só v3 ativa; três registros de auditoria com transições `null→1`, `1→2`, `2→3` e responsável. Não há endpoint de rollback: voltar ao conteúdo de v1 requer um novo POST e cria v4.

## 5. Fluxo clínico, falhas e recuperação

O payload válido vem do exemplo MVP (`ServiceRequest.fhir`, LOINC `2345-7`). A rota clínica não expõe headers de simulação; o timeout padrão é `lab.client.timeout-ms=5000` ms. Exercite 502/504 com um laboratório de teste que responda com erro ou atrase além do timeout, ou com as suítes `FluxoClinicoIntegracaoTest` e `LabLegacyClientTest`.

```powershell
$exemplos = Get-Content '.\fhirsus\src\main\resources\exemplos-mapeamento-mvp.json' -Raw | ConvertFrom-Json
$ok = $exemplos.ServiceRequest.fhir | ConvertTo-Json -Depth 20
$rota = "$api/api/v1/clinical/requests"
$tipo = 'application/fhir+json'

$valido = Invoke-WebRequest -Method Post -Uri $rota -ContentType $tipo -Body $ok
"valido: $($valido.StatusCode) $($valido.Content)"
$vazio = Invoke-WebRequest -Method Post -Uri $rota -ContentType $tipo -Body '{}' -SkipHttpErrorCheck
"vazio: $($vazio.StatusCode) $($vazio.Content)"
$semEquivalencia = Invoke-WebRequest -Method Post -Uri $rota -ContentType $tipo `
    -Body $ok.Replace('2345-7', '9999-9') -SkipHttpErrorCheck
"sem equivalencia: $($semEquivalencia.StatusCode) $($semEquivalencia.Content)"
$pedidoSemCodigo = $ok | ConvertFrom-Json
$pedidoSemCodigo.PSObject.Properties.Remove('code')
$semCodigo = Invoke-WebRequest -Method Post -Uri $rota -ContentType $tipo `
    -Body ($pedidoSemCodigo | ConvertTo-Json -Depth 20) -SkipHttpErrorCheck
"sem codigo: $($semCodigo.StatusCode) $($semCodigo.Content)"
$tipoInvalido = Invoke-WebRequest -Method Post -Uri $rota -ContentType 'text/plain' -Body $ok -SkipHttpErrorCheck
"tipo invalido: $($tipoInvalido.StatusCode) $($tipoInvalido.Content)"
$recuperacao = Invoke-WebRequest -Method Post -Uri $rota -ContentType $tipo -Body $ok
"recuperacao: $($recuperacao.StatusCode) $($recuperacao.Content)"
```

**Falha do laboratório (`502`):** o teste `deveResponderComErroQuandoLaboratorioFalharEProcessarProximoPedido` usa um laboratório de teste que responde `500`, verifica `502` com `OperationOutcome` e depois `200`.

**Timeout do laboratório (`504`):** o teste `deveRecuperarCom200AposTimeoutDoLaboratorio` usa timeout de `200 ms` e atraso de `700 ms`, verifica `504` com `OperationOutcome` e depois `200`.

Na pasta `fhirsus`, execute `mvn -o -B -q '-Dtest=FluxoClinicoIntegracaoTest' test` e registre o resultado da suíte. Para ensaio manual em ambiente implantado, aponte `lab.client.base-url` para um laboratório de teste que falhe ou exceda `lab.client.timeout-ms`; não use headers de simulação na rota clínica.

Esperado no contrato clínico: `200` com Bundle `collection` contendo `DiagnosticReport` e `Observation`; `400` para `{}`; `415` para `text/plain`; `422` para código sem equivalência e sem código; `502` quando o laboratório falha; `504` quando excede o timeout; e `200` no pedido válido seguinte. Cada erro deve ser `OperationOutcome`.

## 6. Frontend e revisão independente

Em terceiro terminal, na pasta `frontend` do mesmo worktree, execute `npm ci`, `npm run check` e `npm run dev`. Abra `http://localhost:5173`, entre como `administrador`, confira a versão ativa, validação, botão **Testar**, importação/salvamento e painel de auditoria. Saia e entre como `editor`: edição permitida e auditoria indisponível. Registre erros de console ou rede que afetem o fluxo. Se usar a UI para salvar uma configuração, a numeração de versões muda; registre a nova sequência e mantenha a matriz coerente.

Peça a **outro integrante** para repetir no SHA final e registrar nome, data, ambiente, comandos, divergências e ajustes em evidência separada ou na seção de reprodução do documento de evidências. Não marque esse critério como cumprido antes da execução independente.

## 7. Matriz e limpeza

| Cenário | Resultado esperado | Registrar |
| :--- | :--- | :--- |
| Flyway V1/V2/V3 e contas demo | 3 migrações bem-sucedidas; 2 contas ativas | histórico e consulta |
| Saúde | `200` e `UP` | status e corpo |
| Basic e CSRF | `401`, `403`, `201` conforme passo 3 | status, `OperationOutcome`, headers sem segredo |
| Papéis | admin consulta auditoria; editor recebe `403` | status e corpo |
| Versões | v1→v2→v3; só v3 ativa; 3 auditorias | respostas e consultas |
| Clínica e falhas | `200`, `400`, `415`, `422`, `502`, `504`, recuperação `200` | status e trechos do corpo |
| Frontend | login, edição, teste, auditoria por papel | passos e observações |
| Reprodução independente | outro integrante conclui no mesmo SHA | nome, ambiente, data, divergências |

Após guardar evidências, pare os processos com `Ctrl+C`. Remova o banco e o usuário **somente se foram criados para este ensaio**:

```powershell
psql -h localhost -U postgres -d postgres -c 'DROP DATABASE fhirsus_api03'
psql -h localhost -U postgres -d postgres -c 'DROP USER fhirsus_api03'
Set-Location '<RAIZ_DO_REPOSITORIO_ORIGINAL>'
git worktree remove ..\api03-validacao
```

O aceite exige todos os cenários acima aprovados no SHA final, comandos e saídas reais registrados, frontend e PostgreSQL reproduzidos por outro integrante e divergências resolvidas ou explicitadas.
