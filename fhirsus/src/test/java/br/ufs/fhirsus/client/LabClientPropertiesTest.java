package br.ufs.fhirsus.client;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.context.properties.bind.BindException;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class LabClientPropertiesTest {

    @Test
    void aceitaTrintaSegundosNaConfiguracao() {
        assertThat(configurarTimeout(30_000).getTimeoutMs()).isEqualTo(30_000);
    }

    @Test
    void aceitaTimeoutMinimoPositivo() {
        assertThat(configurarTimeout(1).getTimeoutMs()).isEqualTo(1);
    }

    @Test
    void rejeitaConfiguracaoAcimaDeTrintaSegundos() {
        assertThatThrownBy(() -> configurarTimeout(30_001))
                .isInstanceOf(BindException.class)
                .hasRootCauseInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejeitaTimeoutAcimaDoLimiteNoConstrutor() {
        assertThatThrownBy(() -> new LabClientProperties("http://localhost/mock/lab", 30_001))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("30000 ms");
    }

    @ParameterizedTest
    @ValueSource(ints = {0, -1, -500})
    void rejeitaTimeoutZeroOuNegativoNaConfiguracao(int timeoutInvalido) {
        assertThatThrownBy(() -> configurarTimeout(timeoutInvalido))
                .isInstanceOf(BindException.class)
                .hasRootCauseInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @ValueSource(ints = {0, -1, -500})
    void rejeitaTimeoutZeroOuNegativoNoConstrutor(int timeoutInvalido) {
        assertThatThrownBy(() -> new LabClientProperties("http://localhost/mock/lab", timeoutInvalido))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("maior que 0 ms");
    }

    @Test
    void aceitaBaseUrlComBarraFinal() {
        LabClientProperties props = new LabClientProperties("http://localhost/mock/lab/", 5000);
        assertThat(props.getBaseUrl()).isEqualTo("http://localhost/mock/lab/");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "ftp://localhost/mock/lab", "nao-e-url", "http://"})
    void rejeitaBaseUrlInvalida(String baseUrlInvalida) {
        assertThatThrownBy(() -> new LabClientProperties(baseUrlInvalida, 5000))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejeitaBaseUrlNula() {
        assertThatThrownBy(() -> new LabClientProperties(null, 5000))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private LabClientProperties configurarTimeout(int timeoutMs) {
        var propriedades = new MapConfigurationPropertySource(Map.of("lab.client.timeout-ms", timeoutMs));
        return new Binder(propriedades).bind("lab.client", LabClientProperties.class).get();
    }
}
