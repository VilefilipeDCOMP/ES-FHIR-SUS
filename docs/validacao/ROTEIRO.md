# Roteiro de validação em ambiente limpo

Este documento descreve o trabalho que falta para concluir a API-03. Ele **não contém resultados de execução**. Escolha o SHA candidato com Filipe após confirmar a integração das pendências acordadas (#96, #100/#110 e #111; #132 já entrou na `dev`). Execute no SHA escolhido, registre apenas saídas observadas em `API-03-EVIDENCIAS-<sha>.md` e peça a outro integrante para reproduzir a instalação e os cenários. Se uma correção mudar o código ou o roteiro, escolha o novo SHA e repita a validação final.

## Trabalho pendente para o responsável pela validação

1. Confirmar quais PRs integram o candidato final e anotar o SHA completo, branch de origem e data. Verificar se o README e este roteiro estão presentes nesse SHA.
2. Preparar banco PostgreSQL **novo** e iniciar Gateway, frontend e laboratório simulado no mesmo candidato. Não reutilizar banco nem volume de execução anterior.
3. Executar cada cenário abaixo, guardar comandos e saídas reais, e preencher a matriz PASSOU/FALHOU. Corrigir divergências antes de declarar o aceite.
4. Registrar ambiente, histórico Flyway, respostas HTTP, versão ativa, auditorias e observações no arquivo de evidências. Não registrar senhas, cookies nem tokens.
5. Obter reprodução independente de outro integrante no **mesmo SHA**, com nome, data, ambiente, resultados e divergências. Esse item não pode ser marcado como concluído pelo executor original.

## 1. Pré-requisitos e isolamento

- PowerShell 7, Git, Node.js 24 LTS e npm. Na execução local: Java 17, Maven 3.10+ ou wrapper e PostgreSQL em `localhost:5432` com `psql`. Na alternativa em contêineres: Docker Compose; `psql` roda dentro do serviço `db`.
- Portas `8080` e `5173` livres. Use somente dados sintéticos. O mock de laboratório roda no próprio Gateway.
- Credencial de superusuário PostgreSQL para criar banco e usuário. Ajuste as senhas locais antes de executar; não publique senhas no documento de evidências.

Na raiz do repositório, após o SHA final estar disponível:

```powershell
$sha = '<SHA_COMPLETO_DO_CANDIDATO>'
git worktree add --detach ..\api03-validacao $sha
Set-Location ..\api03-validacao
git rev-parse HEAD
git branch --show-current
node --version
npm --version
git status --short
```

Na execução local, registre também `java -version`, `mvn -version` e `psql --version`. Com Compose, registre `docker --version`, `docker compose version` e a versão do PostgreSQL com `docker compose exec -T db psql --version`. Alternativa de checkout: `git clone <URL_DO_REPOSITORIO> api03-validacao`, seguido de `git checkout --detach <SHA_COMPLETO_DO_CANDIDATO>`. Confirme `git rev-parse HEAD` antes de qualquer teste. Registre branch de origem, data, SO e versões das ferramentas.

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

Espere a inicialização. As variáveis de demo só criam `administrador` e `editor` quando **ambas** estão definidas e a tabela `usuario` está vazia. Confira as migrações V1 a V5 e as contas sem exibir hashes de senha:

```powershell
psql -h localhost -U fhirsus_api03 -d fhirsus_api03 -c 'SELECT installed_rank, version, description, success FROM flyway_schema_history ORDER BY installed_rank'
psql -h localhost -U fhirsus_api03 -d fhirsus_api03 -c 'SELECT login, papel, ativo FROM usuario ORDER BY login'
```

Esperado no PostgreSQL: cinco migrações bem-sucedidas, tabelas `config_versao`, `auditoria_mapeamento`, `config_ativacao`, `usuario`, `auditoria_transmissao` e `auditoria_descarte`, e duas contas ativas. V1 cria configuração e auditoria de mapeamento; V2 serializa a ativação; V3 cria usuários; V4 cria auditoria de transmissões; V5 protege a auditoria e cria a rotina de descarte. Em banco existente, confirme `AUDITORIA_FUSO_ORIGEM` antes da primeira aplicação da V5; este roteiro usa banco novo.

Para conferir também que a V5 instalou as proteções, execute esta consulta no banco escolhido (com `psql` local ou `docker compose exec -T db psql`):

```sql
SELECT tgrelid::regclass AS tabela, tgname
FROM pg_trigger
WHERE NOT tgisinternal AND tgrelid IN ('public.auditoria_mapeamento'::regclass,
                                      'public.auditoria_transmissao'::regclass)
ORDER BY tabela, tgname;
```

Esperado: um trigger de proteção em cada tabela de auditoria. Não altere ou apague registros para demonstrar a proteção no banco de evidências.

### Alternativa: Docker Compose com volume novo

Se não houver PostgreSQL, Java 17 e `psql` no host, execute os três serviços no Docker. Na **raiz do worktree**, use um nome de projeto exclusivo para que o volume do banco seja novo; não misture esta opção com o banco local acima:

```powershell
$projeto = 'api03-' + $sha.Substring(0, 8)
$env:DB_NAME = 'fhirsus_api03'
$env:DB_USER = 'fhirsus_api03'
$env:DB_PASSWORD = '<SENHA_LOCAL_DO_BANCO>'
$env:FHIRSUS_DEMO_ADMIN_PASSWORD = '<SENHA_LOCAL_DO_ADMIN>'
$env:FHIRSUS_DEMO_EDITOR_PASSWORD = '<SENHA_LOCAL_DO_EDITOR>'
docker compose -p $projeto up --build -d
docker compose -p $projeto ps
docker compose -p $projeto exec -T db psql -U fhirsus_api03 -d fhirsus_api03 `
    -c 'SELECT installed_rank, version, description, success FROM flyway_schema_history ORDER BY installed_rank'
docker compose -p $projeto exec -T db psql -U fhirsus_api03 -d fhirsus_api03 `
    -c 'SELECT login, papel, ativo FROM usuario ORDER BY login'
```

Confirme `healthy` para `db` e `backend`, e acesso ao frontend em `http://localhost:5173`. O Compose expõe o backend em `http://localhost:8080`. Não copie senhas para as evidências.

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
$reativada = Invoke-WebRequest @admin -WebSession $sessao -Headers $csrf -Method Post `
    -Uri "$api/api/config/versoes/1/reativar"
"reativacao: $($reativada.StatusCode) $($reativada.Content)"
(Invoke-WebRequest @admin -Uri "$api/api/config/ativa").Content
(Invoke-WebRequest @admin -Uri "$api/api/config/versoes").Content
(Invoke-WebRequest @admin -Uri "$api/api/auditoria").Content
```

Esperado: antes da reativação, versões 3, 2, 1 em ordem decrescente, só v3 ativa e três registros de auditoria (`null→1`, `1→2`, `2→3`). `POST /api/config/versoes/1/reativar` retorna `200`, volta a ativar v1 **sem criar v4** e acrescenta a transição `3→1` na auditoria. Registre `versaoAtual`, `versaoAnterior` e `responsavel`. Tanto `ADMINISTRADOR` quanto `EDITOR` podem reativar, mas apenas o administrador consulta a auditoria.

## 5. Fluxo clínico, falhas e recuperação

O payload válido vem do exemplo MVP (`ServiceRequest.fhir`, LOINC `2345-7`). A rota clínica não expõe headers de simulação; o timeout padrão é `lab.client.timeout-ms=5000` ms. Exercite 502/504 com um laboratório de teste que responda com erro ou atrase além do timeout, ou com as suítes `FluxoClinicoIntegracaoTest` e `LabLegacyClientTest`.

```powershell
$exemplos = Get-Content '.\fhirsus\src\main\resources\exemplos-mapeamento-mvp.json' -Raw | ConvertFrom-Json
$ok = $exemplos.ServiceRequest.fhir | ConvertTo-Json -Depth 20
$rota = "$api/api/v1/clinical/requests"
$tipo = 'application/fhir+json'

$valido = Invoke-WebRequest -Method Post -Uri $rota -ContentType $tipo -Body $ok
"valido: $($valido.StatusCode) $($valido.Content)"
"correlacao: $($valido.Headers['X-Correlation-Id'])"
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

Na pasta `fhirsus`, execute `./mvnw -B '-Dtest=FluxoClinicoIntegracaoTest' test` (PowerShell: `.\mvnw.cmd -B '-Dtest=FluxoClinicoIntegracaoTest' test`) e registre o resultado da suíte e os status exibidos. A suíte usa um servidor HTTP de laboratório de teste e prova `502`, `504` e recuperação; identifique a evidência como **teste automatizado**, separado dos pedidos manuais no PostgreSQL novo. Para execução manual, configure `lab.client.base-url` para um laboratório de teste que falhe ou exceda `lab.client.timeout-ms`, reinicie o Gateway e registre os pedidos HTTP reais. Não use headers de simulação na rota clínica: `X-Mock-*` pertence apenas ao endpoint do mock.

Esperado no contrato clínico: `200` com Bundle `collection` contendo `DiagnosticReport` e `Observation`; `400` para `{}`; `415` para `text/plain`; `422` para código sem equivalência e sem código; `502` quando o laboratório falha; `504` quando excede o timeout; e `200` no pedido válido seguinte. Cada erro deve ser `OperationOutcome`.

### Auditoria das transmissões

Após os pedidos clínicos, consulte como administrador e como editor:

```powershell
$transmissoes = Invoke-WebRequest @admin -Uri "$api/api/auditoria/transmissoes?page=0&size=20"
"transmissoes: $($transmissoes.StatusCode) $($transmissoes.Content)"
$transmissoesEditor = Invoke-WebRequest @editor -Uri "$api/api/auditoria/transmissoes" -SkipHttpErrorCheck
"editor na auditoria de transmissoes: $($transmissoesEditor.StatusCode) $($transmissoesEditor.Content)"
```

Esperado: `200` com histórico paginado para o administrador, contendo os desfechos dos pedidos e o `id` de correlação; `403` para o editor. Compare ao menos um `id` com o header `X-Correlation-Id` registrado acima. Registre a versão de configuração associada e os status HTTP. A auditoria não deve expor conteúdo clínico ou senhas.

## 6. Frontend e revisão independente

Na execução local, em terceiro terminal, na pasta `frontend` do mesmo worktree, execute `npm ci`, `npm run check` e `npm run dev`. Com Compose, o frontend já está em `http://localhost:5173`; execute `npm ci` e `npm run check` separadamente no worktree para registrar a verificação de código.

Abra a interface e entre como `administrador`. Confira versão ativa, edição, validação, botão **Testar**, importação/salvamento, reativação de v1 na interface, painel de auditoria de mapeamento, auditoria de transmissões e gestão de usuários. Saia e entre como `editor`: edição e reativação permitidas, auditoria e gestão de usuários indisponíveis. Registre erros de console ou rede que afetem o fluxo. Se a UI salvar ou reativar uma configuração, registre a sequência resultante e mantenha a matriz coerente.

Peça a **outro integrante** para repetir no SHA final e registrar nome, data, ambiente, comandos, divergências e ajustes em evidência separada ou na seção de reprodução do documento de evidências. Não marque esse critério como cumprido antes da execução independente.

## 7. Matriz e limpeza

| Cenário | Resultado esperado | Registrar |
| :--- | :--- | :--- |
| Flyway V1–V5 e contas demo | 5 migrações bem-sucedidas; 2 contas ativas | histórico e consulta |
| Saúde | `200` e `UP` | status e corpo |
| Basic e CSRF | `401`, `403`, `201` conforme passo 3 | status, `OperationOutcome`, headers sem segredo |
| Papéis | admin consulta auditorias e usuários; editor recebe `403` | status e corpo |
| Versões | v1→v2→v3; reativar v1 sem v4; 4 auditorias | respostas e consultas |
| Clínica e falhas | `200`, `400`, `415`, `422`, `502`, `504`, recuperação `200` | status e trechos do corpo |
| Auditoria de transmissões | `200` paginado para admin, `403` para editor; correlação por ID | resposta sem conteúdo clínico |
| Frontend | login, edição, teste, reativação, auditorias e usuários por papel | passos e observações |
| Reprodução independente | outro integrante conclui no mesmo SHA | nome, ambiente, data, divergências |

No arquivo de evidências, inclua SHA completo e branch, data e SO, versões de Java/Node/Maven/PostgreSQL, modo de execução (local ou Compose), comandos exatos, saídas reais com status e trechos de `OperationOutcome`/Bundle, histórico Flyway, matriz PASSOU/FALHOU, divergências e correções. Não reutilize os resultados de `docs/EVIDENCIAS-API.md` como se fossem desta execução.

Após guardar evidências, pare os processos com `Ctrl+C`. Remova o banco e o usuário **somente se foram criados para este ensaio**:

```powershell
psql -h localhost -U postgres -d postgres -c 'DROP DATABASE fhirsus_api03'
psql -h localhost -U postgres -d postgres -c 'DROP USER fhirsus_api03'
Set-Location '<RAIZ_DO_REPOSITORIO_ORIGINAL>'
git worktree remove ..\api03-validacao
```

Se usou Compose, na raiz do worktree execute `docker compose -p $projeto down --volumes` **somente para o projeto exclusivo deste ensaio**; depois volte ao repositório original e remova o worktree. A opção `--volumes` apaga o banco desse projeto.

O aceite exige todos os cenários acima aprovados no SHA final, comandos e saídas reais registrados, frontend e PostgreSQL reproduzidos por outro integrante e divergências resolvidas ou explicitadas.
