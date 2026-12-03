package br.ufs.fhirsus.scenarios;

import br.ufs.fhirsus.ConfiguracaoSinteticaTeste;
import br.ufs.fhirsus.client.LabClientProperties;
import br.ufs.fhirsus.config.service.ConfigService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"server.address=127.0.0.1", "lab.mock.simulacao-habilitada=false"}
)
class SimulacaoDesabilitadaIntegracaoTest {

    @LocalServerPort
    private int porta;

    @Autowired
    private LabClientProperties laboratorio;

    @Autowired
    private ConfigService configuracao;

    private final HttpClient cliente = HttpClient.newHttpClient();
    private final JsonMapper json = JsonMapper.builder().build();

    @BeforeEach
    void configurarLaboratorioNaPortaDoServidor() {
        laboratorio.setBaseUrl("http://127.0.0.1:" + porta + "/mock/lab");
        configuracao.salvar(ConfiguracaoSinteticaTeste.conteudoLegado());
    }

    @Test
    void deveIgnorarHeadersDeSimulacaoNoGatewayQuandoPropriedadeEstiverDesabilitada() throws Exception {
        String payload = new ClassPathResource("fixtures/solicitacao-bundle-entrada.json")
                .getContentAsString(StandardCharsets.UTF_8);

        HttpRequest requisicao = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + porta + "/api/v1/clinical/requests"))
                .timeout(Duration.ofSeconds(10))
                .header("Content-Type", "application/fhir+json")
                .header("Accept", "application/fhir+json")
                .header("X-Simular-Falha-Lab", "true")
                .header("X-Simular-Delay-Lab-Ms", "50000")
                .POST(HttpRequest.BodyPublishers.ofString(payload))
                .build();

        HttpResponse<String> resposta = cliente.send(requisicao, HttpResponse.BodyHandlers.ofString());

        assertThat(resposta.statusCode()).isEqualTo(200);
        JsonNode bundle = json.readTree(resposta.body());
        assertThat(bundle.path("resourceType").asText()).isEqualTo("Bundle");
        assertThat(bundle.at("/entry/0/resource/resourceType").asText()).isEqualTo("DiagnosticReport");
    }

    @Test
    void deveIgnorarHeadersDeSimulacaoNoMockQuandoPropriedadeEstiverDesabilitada() throws Exception {
        String pedidoLegado = "{\"codigo_pedido\":\"PED-001\",\"codigo_exame\":\"EXAME-001\"}";

        HttpRequest requisicao = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + porta + "/mock/lab/pedidos"))
                .timeout(Duration.ofSeconds(10))
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .header("X-Mock-Fail", "true")
                .header("X-Mock-Delay-Ms", "50000")
                .POST(HttpRequest.BodyPublishers.ofString(pedidoLegado))
                .build();

        HttpResponse<String> resposta = cliente.send(requisicao, HttpResponse.BodyHandlers.ofString());

        assertThat(resposta.statusCode()).isEqualTo(200);
        JsonNode laudo = json.readTree(resposta.body());
        assertThat(laudo.path("status_execucao").asText()).isEqualTo("CONCLUIDO");
    }
}
