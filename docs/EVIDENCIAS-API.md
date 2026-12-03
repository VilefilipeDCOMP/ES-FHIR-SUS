# Relatório de Evidências de Testes — API / Gateway (P3)
**Projeto:** FHIR SUS+ · **Recorte:** Projeto Integrador P3  
**Frente:** API / Gateway · **Responsável:** Bruno Carvalho Santana Rocha (@BrunocsRocha)  
**Data da Execução:** 22/11/2026 · **Ambiente:** Java 21 / Spring Boot 4.0.10 / Maven 3.9  

[Aceite da CONV-01 no P4](#aceite-da-conv-01-no-p4) · [Evidência da CONV-02 no P4](#evidência-da-conv-02-no-p4) · [Evidência da CONV-03 no P4](#evidência-da-conv-03-no-p4) · [Evidência da CONV-04 no P4](#evidência-da-conv-04-no-p4)

---

## 1. Resumo Executivo da Suíte de Testes

A suíte automatizada de testes do Gateway foi construída para cobrir a matriz completa de cenários de sucesso, validação sintática e semântica, resiliência de rede e conformidade com os contratos HL7 FHIR R4 acordados (CT-01, CT-02, CT-04, CT-05, ADR03, ADR09 e UC-01 do P2).

Após o merge de integração com as frentes dos colegas (Danilo Campos, Luiz Manoel e Filipe Ciríaco), a suíte completa conta com o adaptador oficial `MotorConversaoAdapter`, conectando o Gateway ao motor de regras em memória, ao validador HAPI FHIR R4 e ao versionamento em PostgreSQL.

* **Total de Testes do Gateway e Adaptação:** 35 testes
* **Total da Suíte Integrada do Projeto (Todos os Integrantes):** 97 testes
* **Total de Falhas / Erros:** 0 falhas / 0 erros
* **Taxa de Sucesso:** 100% (`BUILD SUCCESS`)
* **Tempo de Execução da Suíte Completa:** ~1 min 12 s

---

## 2. Matriz Completa de Cenários Integrados (`GatewayScenariosTestSuiteTest`)

Esta suíte consome diretamente as fixtures sintéticas padronizadas em `src/test/resources/fixtures/`:

| Cenário | Descrição do Teste | Fixture de Entrada | Resposta Esperada | Status HTTP | Resultado |
|:---:|:---|:---|:---|:---:|:---:|
| **01** | Sucesso com Bundle completo (`ServiceRequest` + `Patient`) | `solicitacao-bundle-entrada.json` | `Bundle` collection com `DiagnosticReport` e `Observation` | **`200 OK`** | ✅ PASSOU |
| **02** | Sucesso com `ServiceRequest` isolado (`application/fhir+json`) | `solicitacao-servicerequest-isolado.json` | `Bundle` collection com `DiagnosticReport` e `Observation` | **`200 OK`** | ✅ PASSOU |
| **03** | Rejeição de payload vazio ou malformado | `erro-payload-vazio.json` | `OperationOutcome` (`code: "structure"`) | **`400 Bad Request`** | ✅ PASSOU |
| **04** | Rejeição de recurso incompatível (ex: `Observation` na entrada) | `erro-recurso-incompativel.json` | `OperationOutcome` (`code: "invalid"`) | **`422 Unprocessable`** | ✅ PASSOU |
| **05** | Rejeição de `ServiceRequest` sem código de exame (`code`) | `erro-sem-codigo-exame.json` | `OperationOutcome` (`expression: "ServiceRequest.code"`) | **`422 Unprocessable`** | ✅ PASSOU |
| **06** | Rejeição de `ServiceRequest` sem identificador (`identifier`) | `erro-sem-identificador-pedido.json` | `OperationOutcome` (`expression: "ServiceRequest.identifier"`) | **`422 Unprocessable`** | ✅ PASSOU |
| **07** | Indisponibilidade remota do laboratório (falha HTTP 5xx do lab) | `solicitacao-servicerequest-isolado.json` | `OperationOutcome` (`code: "transient"`) | **`502 Bad Gateway`** | ✅ PASSOU |
| **08** | Timeout na comunicação com o laboratório excedido | `solicitacao-servicerequest-isolado.json` | `OperationOutcome` (`code: "timeout"`) | **`504 Gateway Timeout`** | ✅ PASSOU |
| **09** | Health check operacional do Gateway | N/A (`GET /api/v1/health`) | `HealthStatusDto` (`status: "UP"`, metadados P3) | **`200 OK`** | ✅ PASSOU |
| **10** | Processamento direto do Mock do Laboratório | `pedido-legado.json` | JSON com laudo concluído e protocolo | **`200 OK`** | ✅ PASSOU |
| **11** | Solicitação com múltiplos exames/resultados (1 `DiagnosticReport` + 3 `Observation`s) | `resposta-laboratorio-multiplos-exames.json` | `Bundle` collection com 4 recursos correlacionados | **`200 OK`** | ✅ PASSOU |

---

## 3. Cobertura por Classe de Teste da Frente Gateway

| Classe de Teste | Quantidade de Testes | Foco Arquitetural | Status |
|:---|:---:|:---|:---:|
| `GatewayScenariosTestSuiteTest` | 11 | Matriz completa de cenários com fixtures JSON | ✅ 11/11 PASSOU |
| `ClinicalGatewayControllerTest` | 7 | Controller clínico REST e tratamento global de erros | ✅ 7/7 PASSOU |
| `LabMockControllerTest` | 5 | Mock do laboratório legado (sucesso, rejeição e simulação de erro) | ✅ 5/5 PASSOU |
| `MotorConversaoAdapterTest` | 5 | Adaptador do motor oficial, integração com PostgreSQL e fallback | ✅ 5/5 PASSOU |
| `LabLegacyClientTest` | 4 | Cliente HTTP nativo do Java 21 com timeout de socket e leitura | ✅ 4/4 PASSOU |
| `ClinicalOrchestratorServiceTest` | 1 | Pipeline Pipes and Filters e montagem correlacionada do Bundle | ✅ 1/1 PASSOU |
| `PipelineFiltersInspectionTest` | 1 | Inspeção detalhada passo a passo dos 5 filtros do pipeline | ✅ 1/1 PASSOU |
| `HealthControllerTest` | 1 | Rota operacional de diagnóstico e metadados P3 | ✅ 1/1 PASSOU |
| **TOTAL GATEWAY** | **35** | **Cobertura Integral das Issues API-01 a API-05 + Adaptação** | **100% SUCESSO** |

---

## 4. Cobertura da Suíte Completa Integrada (Todos os Integrantes)

| Módulo / Frente | Responsável | Classes Testadas | Quantidade de Testes | Status |
|:---|:---|:---|:---:|:---:|
| **API / Gateway** | Bruno Rocha | `ClinicalGatewayController`, `ClinicalOrchestratorService`, `LabLegacyClient`, `LabMockController`, `HealthController`, `MotorConversaoAdapter` | 35 | ✅ 35/35 PASSOU |
| **Motor de Conversão** | Luiz Manoel | `MotorConversao`, `CaminhoJson`, `DominioValores`, `ValidacaoCaminhos`, `SaidaJson` | 21 | ✅ 21/21 PASSOU |
| **Configuração & Banco** | Danilo Campos | `ConfigController`, `ConfigService`, `ConfigValidator`, `ConfigParser` | 26 | ✅ 26/26 PASSOU |
| **Validação FHIR R4** | Filipe Ciríaco | `ValidadorFhir` (HAPI FHIR R4 Validator) | 14 | ✅ 14/14 PASSOU |
| **Aplicação** | Geral | `FhirsusApplicationTests` (Carregamento do Contexto Spring Boot) | 1 | ✅ 1/1 PASSOU |
| **TOTAL GERAL** | **Equipe FHIR SUS+** | **46 classes de produção** | **97** | **100% SUCESSO** |

---

## 5. Log Real de Execução do Maven

```text
[INFO] -------------------------------------------------------
[INFO]  T E S T S
[INFO] -------------------------------------------------------
[INFO] Running br.ufs.fhirsus.client.LabLegacyClientTest
[INFO] Tests run: 4, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 4.237 s -- in br.ufs.fhirsus.client.LabLegacyClientTest
[INFO] Running br.ufs.fhirsus.config.ConfigControllerTest
[INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 7.781 s -- in br.ufs.fhirsus.config.ConfigControllerTest
[INFO] Running br.ufs.fhirsus.config.ConfigParserTest
[INFO] Tests run: 14, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.089 s -- in br.ufs.fhirsus.config.ConfigParserTest
[INFO] Running br.ufs.fhirsus.config.ConfigServiceTest
[INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.176 s -- in br.ufs.fhirsus.config.ConfigServiceTest
[INFO] Running br.ufs.fhirsus.config.ConfigValidatorTest
[INFO] Tests run: 2, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.046 s -- in br.ufs.fhirsus.config.ConfigValidatorTest
[INFO] Running br.ufs.fhirsus.controller.ClinicalGatewayControllerTest
[INFO] Tests run: 7, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.158 s -- in br.ufs.fhirsus.controller.ClinicalGatewayControllerTest
[INFO] Running br.ufs.fhirsus.controller.HealthControllerTest
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.016 s -- in br.ufs.fhirsus.controller.HealthControllerTest
[INFO] Running br.ufs.fhirsus.engine.MotorConversaoAdapterTest
[INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.203 s -- in br.ufs.fhirsus.engine.MotorConversaoAdapterTest
[INFO] Running br.ufs.fhirsus.FhirsusApplicationTests
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.298 s -- in br.ufs.fhirsus.FhirsusApplicationTests
[INFO] Running br.ufs.fhirsus.map.MotorConversaoTest
[INFO] Tests run: 21, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.197 s -- in br.ufs.fhirsus.map.MotorConversaoTest
[INFO] Running br.ufs.fhirsus.mock.LabMockControllerTest
[INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.033 s -- in br.ufs.fhirsus.mock.LabMockControllerTest
[INFO] Running br.ufs.fhirsus.scenarios.GatewayScenariosTestSuiteTest
[INFO] Tests run: 11, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.183 s -- in br.ufs.fhirsus.scenarios.GatewayScenariosTestSuiteTest
[INFO] Running br.ufs.fhirsus.scenarios.PipelineFiltersInspectionTest
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.021 s -- in br.ufs.fhirsus.scenarios.PipelineFiltersInspectionTest
[INFO] Running br.ufs.fhirsus.service.ClinicalOrchestratorServiceTest
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.020 s -- in br.ufs.fhirsus.service.ClinicalOrchestratorServiceTest
[INFO] Running br.ufs.fhirsus.validacao.ValidadorFhirTest
[INFO] Tests run: 14, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 25.50 s -- in br.ufs.fhirsus.validacao.ValidadorFhirTest
[INFO] 
[INFO] Results:
[INFO] 
[INFO] Tests run: 97, Failures: 0, Errors: 0, Skipped: 0
[INFO] 
[INFO] ------------------------------------------------------------------------
[INFO] BUILD SUCCESS
[INFO] ------------------------------------------------------------------------
```

## Aceite da CONV-01 no P4

Bruno aprovou o contrato do Gateway em 02/12/2026 após a validação local da branch
`feature/conv-01-corrigir-fallbacks`, baseada em `c2c950b` com as alterações da CONV-01.

O endpoint `POST /api/v1/clinical/requests` devolve um `OperationOutcome` com `severity` igual a `error`.

| Cenário | HTTP | `issue.code` | Identificador em `issue.diagnostics` |
|---|---:|---|---|
| Configuração ativa ausente | `503` | `processing` | `SEM_CONFIG_ATIVA` |
| Banco de configurações indisponível | `503` | `transient` | `BANCO_INDISPONIVEL` |
| Código sem equivalência, na ida ou na volta | `422` | `not-supported` | `CODIGO_SEM_EQUIVALENCIA` |

O motor usa a configuração ativa e as equivalências declaradas nela. As falhas na ida interrompem o fluxo antes de chamar o laboratório. Quando o código sem equivalência vem do laboratório, o Gateway rejeita o resultado e devolve o mesmo `422`. A requisição válida seguinte retorna `200` depois da recuperação.

- `mvn -o -B -pl fhirsus verify` executou **285 testes**, com zero falhas, erros ou testes ignorados. O [teste de integração do Gateway](../fhirsus/src/test/java/br/ufs/fhirsus/controller/ClinicalGatewayIntegrationTest.java) verifica os erros, o código sem equivalência nas duas direções e a recuperação.
- No ensaio local com PostgreSQL 18.6 e a [fixture sintética do MVP](../fhirsus/src/test/resources/fixtures/mapeamento-mvp-sintetico.json), os três erros na entrada produziram os retornos aprovados e zero chamadas ao laboratório. A requisição válida seguinte retornou `200` com a observação LOINC `2345-7`. O mesmo Gateway voltou a responder após o PostgreSQL ser religado.

## Evidência da CONV-02 no P4

A branch `feature/fixar-versao-por-requisicao`, baseada em `ebdbe24`, carrega a configuração ativa uma vez por requisição clínica, logo após validar a entrada. O Gateway reutiliza esse modelo no envio ao laboratório e na conversão da resposta.

Em 02/12/2026, o [teste de integração da troca de versão](../fhirsus/src/test/java/br/ufs/fhirsus/scenarios/FluxoConfiguracaoClinicaIntegracaoTest.java#L127) usou duas variantes da fixture sintética do MVP. A primeira requisição enviou `LAB-042` sob a versão A. O teste ativou B via `POST /api/config` e confirmou a versão ativa antes de liberar o retorno do laboratório simulado. A primeira resposta trouxe duas observações com as regras de A. A requisição seguinte enviou `LAB-142` e trouxe duas observações com as regras de B, com o mesmo Gateway em execução. As duas respostas retornaram `200` e passaram pela validação HAPI FHIR R4.

- `mvn -o -B -pl fhirsus verify` executou **286 testes**, com zero falhas, erros ou testes ignorados.
- O cenário de troca também passou isoladamente no PostgreSQL 18.6 local, após a aplicação das migrações V1 e V2.

## Evidência da CONV-03 no P4

A branch `feature/laudo-por-regras`, baseada em `2b63651`, gera o `DiagnosticReport` com as regras `toFHIR` da configuração capturada no início da requisição. O Gateway vincula o laudo ao pedido, ao paciente e às observações e valida o Bundle com HAPI FHIR R4.

Em 02/12/2026, os [testes HTTP da CONV-03](../fhirsus/src/test/java/br/ufs/fhirsus/scenarios/FluxoConfiguracaoClinicaIntegracaoTest.java) ativaram a fixture sintética do MVP e uma segunda versão com uma regra diferente para `conclusion`. A mesma entrada retornou `200` nos dois casos, com a conclusão correspondente à regra ativa e as mesmas relações entre os recursos. O teste também verificou o identificador do laboratório, o status e o código do laudo.

| Cenário de erro | Resposta |
|---|---|
| Regra gera status inválido ou recurso de outro tipo | `500` com `OperationOutcome` e `issue.code` igual a `exception`. A requisição válida seguinte retorna `200` após ativar uma regra válida. |
| Configuração ativa sem `DiagnosticReport.toFHIR` | `422` com `OperationOutcome` e diagnóstico `MAPEAMENTO_INEXISTENTE`. Para gerar o laudo, publique uma versão da configuração com as regras de `DiagnosticReport.toFHIR`. |

- `mvn -o -B -pl fhirsus verify` executou **290 testes** com zero falhas, erros ou testes ignorados.
- Os quatro cenários HTTP da CONV-03 também passaram no PostgreSQL 18.6 local após as migrações V1 e V2.
- `npm run check` concluiu a checagem do frontend com **52 testes aprovados** em Node 24.22.3. O teste de contrato validou a paridade da configuração sintética da demo entre o frontend e o backend.

## Evidência da CONV-04 no P4

A branch `feature/testar-conversao`, baseada em `60fd44c`, expõe `POST /api/config/testar` no `ConfigController`. O endpoint recebe o rascunho do editor e o converte com o `MotorConversao`, usando as regras recebidas na requisição. A chamada não lê nem grava no banco, não registra auditoria e não chama o laboratório. A entrega cobre apenas o backend. A integração do botão Testar pertence à FE-01.

### Contrato

A requisição segue o corpo que `frontend/src/services/httpMappingApi.ts` já envia:

```json
{
  "config": { "mapeamentos": [ ... ], "dominios": [ ... ] },
  "recurso": "Observation",
  "sentido": "FHIR_PARA_LEGADO",
  "exemploJson": { "resourceType": "Observation", ... }
}
```

`sentido` aceita `FHIR_PARA_LEGADO` (motor `TO_LEGADO`) e `LEGADO_PARA_FHIR` (motor `TO_FHIR`). O rascunho passa pelo `ConfigParser` e pelo `ConfigValidator`, os mesmos de `POST /api/config/validar`.

| Situação | HTTP | Corpo |
|---|---:|---|
| Conversão concluída | `200` | `{ "valido": true, "erros": [], "resultado": { ... } }`, com `resultado` igual à saída de `MotorConversao.converter` |
| Campo ausente, `sentido` desconhecido ou `exemploJson` que não é objeto | `400` | `erro: REQUISICAO_INVALIDA` e `detalhes[{ caminho, mensagem }]` |
| JSON malformado, campo desconhecido ou tipo de conversão desconhecido no rascunho | `400` | `erro: CONFIG_SINTAXE` |
| Rascunho reprovado pelo `ConfigValidator` | `422` | `erro: CONFIG_INVALIDA` e `detalhes[{ caminho, mensagem }]` com caminhos `mapeamentos[i].toFHIR[j]...` |
| Falha de conversão no motor | `422` | `erro: FALHA_CONVERSAO`, `codigo` (`FalhaConversao.Codigo`), `caminho`, `mensagem` e `detalhes[{ caminho, codigo, mensagem }]` |

O formato `detalhes[{ caminho, mensagem }]` é o mesmo que o editor já interpreta em `/validar` e `/config`.

### Testes de aceite

Os testes estão em [TestarConversaoControllerTest](../fhirsus/src/test/java/br/ufs/fhirsus/config/TestarConversaoControllerTest.java), com a [fixture sintética do MVP](../fhirsus/src/test/resources/fixtures/mapeamento-mvp-sintetico.json) e os [exemplos do MVP](../fhirsus/src/test/resources/fixtures/exemplos-mapeamento-mvp.json). `ConfigVersaoRepository`, `AuditoriaMapeamentoRepository`, `AuditoriaService` e `LabLegacyClient` são *spies* do Spring. Cada chamada ao endpoint termina com `verifyNoInteractions` nesses quatro beans, o que prova zero leituras, zero gravações, zero registros de auditoria e zero chamadas ao laboratório.

| Cenário | Resultado |
|---|---|
| Oito recursos do MVP, cenário principal e variantes, nos dois sentidos (30 casos) | `200`. O `resultado` HTTP é igual à chamada direta `MotorConversao.converter` com a mesma entrada e a mesma configuração. Os casos executam a expressão JSONata de `ServiceRequest.numeroPedido` e `Practitioner.identificador`, as transformações `formatar_data`, `apenas_numeros` e `para_decimal` e a obrigatoriedade condicional de `Observation` |
| Obrigatoriedade condicional não acionada: `Observation` preliminar ou `PARCIAL` sem resultado, nos dois sentidos | `200`, igual ao motor e sem o campo opcional |
| Obrigatoriedade condicional acionada: `final` sem `valueQuantity` ou `LIBERADO` sem `resultado` | `422 FALHA_CONVERSAO`, `CAMPO_OBRIGATORIO` em `resultado` e em `valueQuantity.value` |
| `$assert` JSONata com dois identificadores do pedido | `422 FALHA_CONVERSAO`, `VALOR_INVALIDO` em `numeroPedido` |
| Código sem equivalência em `PractitionerRole` | `422 FALHA_CONVERSAO`, `CODIGO_SEM_EQUIVALENCIA` em `$.code[0].coding[0].code` |
| Rascunho com transformação inexistente e JSONata malformado na regra e na condição | `422 CONFIG_INVALIDA` com os três caminhos das regras |
| Rascunho com campo desconhecido | `400 CONFIG_SINTAXE` |
| Sentido desconhecido | `400 REQUISICAO_INVALIDA` em `sentido` |
| Banco sem configuração ativa | `200` com a saída do motor. `GET /api/config/ativa` continua `404 SEM_CONFIG_ATIVA` e versões e auditoria continuam vazias |
| Rascunho diferente da versão ativa | Com a fixture do MVP ativa como versão 1, o rascunho altera a constante `ServiceRequest.origem` e torna `DiagnosticReport.conclusion` uma expressão JSONata. A ida retorna `origem = RASCUNHO_EDITOR_P4` e a volta retorna a conclusão com o sufixo `[rascunho]`. As duas saídas diferem da versão ativa e são iguais ao motor com o rascunho. `GET /api/config/ativa`, `/api/config/versoes` e `/api/auditoria` retornam o mesmo conteúdo antes e depois das chamadas |

Também foram adicionados ao [ConfigParserTest](../fhirsus/src/test/java/br/ufs/fhirsus/config/ConfigParserTest.java) o mapeamento dos dois sentidos, a preservação de decimais e a rejeição de requisição incompleta. O [ConfigControllerTest](../fhirsus/src/test/java/br/ufs/fhirsus/config/ConfigControllerTest.java) passou a cobrir o corpo ausente em `/api/config/testar`.

- Em 02/12/2026, `mvn -o -B -pl fhirsus verify` executou **329 testes** com zero falhas, erros ou testes ignorados. Ambiente: Java 24.0.1, Maven 3.9.11 e H2 em memória, com alvo de compilação Java 17.
- `TestarConversaoControllerTest` executou 36 testes. `ConfigParserTest` executou 8.
- O ensaio do endpoint em PostgreSQL 18 não foi executado nesta entrega. Como a chamada não acessa o banco, a ausência de interação foi verificada pelos *spies*.

### Pendências registradas para a FE-01 (Arthur)

O endpoint segue o contrato atual de `httpMappingApi.ts`, e o editor já consegue chamá-lo sem alterações. Os ajustes de interface abaixo ficam com a FE-01:

1. Marcar como `MOTOR` o resultado `200` de `/api/config/testar` e manter `PREVIA_LOCAL` somente no fallback por `404` e no modo mock. Essa marcação já está em `origin/feature/frontend-testar-previa`.
2. Diferenciar no resumo do card os erros `CONFIG_INVALIDA`/`CONFIG_SINTAXE` (rascunho rejeitado) dos erros `FALHA_CONVERSAO` (falha no exemplo). Hoje os dois aparecem como "Falha ao executar teste de conversão no motor".
3. Mapear o `caminho` de `FALHA_CONVERSAO` para a regra do recurso e do sentido testados. O campo traz o destino (`resultado`) ou a origem (`$.code[0].coding[0].code`) da regra. `interpretarLocalErro` só reconhece caminhos `mapeamentos[i]...`.
4. Conferir pela interface uma saída igual à da conversão de referência e mostrar que a versão ativa permanece igual, conforme o aceite da FE-01.

O endpoint ainda não consta em `static/openapi.yaml`. A atualização acompanha o alinhamento da API-01.
