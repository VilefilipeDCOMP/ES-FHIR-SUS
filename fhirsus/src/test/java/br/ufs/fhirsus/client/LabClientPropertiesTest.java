package br.ufs.fhirsus.client;

import org.junit.jupiter.api.Test;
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

    private LabClientProperties configurarTimeout(int timeoutMs) {
        var propriedades = new MapConfigurationPropertySource(Map.of("lab.client.timeout-ms", timeoutMs));
        return new Binder(propriedades).bind("lab.client", LabClientProperties.class).get();
    }
}
