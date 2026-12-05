package br.ufs.fhirsus;

import br.ufs.fhirsus.config.domain.ConfigParser;
import br.ufs.fhirsus.config.service.ConfigService;
import br.ufs.fhirsus.map.MapeamentoConfig;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

public final class ConfiguracaoSinteticaTeste {
    private ConfiguracaoSinteticaTeste() {}

    public static String conteudo() {
        return ler("mapeamento-mvp-sintetico.json");
    }

    public static String conteudoLegado() {
        return ler("fixtures/mapeamento-p3-legado.json");
    }

    public static String exemplos() {
        return ler("exemplos-mapeamento-mvp.json");
    }

    private static String ler(String caminho) {
        try {
            return new ClassPathResource(caminho).getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public static MapeamentoConfig modelo() {
        return new ConfigParser().parse(conteudo());
    }

    public static ConfigService servicoComConfiguracaoLegadaAtiva() {
        ConfigService service = mock(ConfigService.class);
        var modelo = new ConfigParser().parse(conteudoLegado());
        when(service.ativaComoModelo()).thenReturn(Optional.of(modelo));
        when(service.ativaVersionada()).thenReturn(Optional.of(new ConfigService.ConfiguracaoAtiva(1, modelo)));
        return service;
    }
}
