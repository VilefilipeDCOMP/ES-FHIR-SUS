package br.ufs.fhirsus.config;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import br.ufs.fhirsus.config.entity.ConfigVersaoEntity;

import org.springframework.test.util.AopTestUtils;
import br.ufs.fhirsus.config.domain.*;
import br.ufs.fhirsus.config.repository.AuditoriaMapeamentoRepository;
import br.ufs.fhirsus.config.repository.ConfigVersaoRepository;
import br.ufs.fhirsus.config.service.AuditoriaService;
import br.ufs.fhirsus.config.service.ConfigService;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

@SpringBootTest
class ConfigServiceTest {

    @Autowired ConfigService service;
    @Autowired ConfigVersaoRepository configRepo;
    @Autowired AuditoriaMapeamentoRepository auditoriaRepo;
    @MockitoSpyBean AuditoriaService auditoriaService;

    @BeforeEach
    void limpar() {
        auditoriaRepo.deleteAll();
        configRepo.deleteAll();
    }

    @Test
    void salvaComoAtivaEAudita() {
        var v = service.salvar(Fixtures.ler("config-valida.json"));
        assertEquals(1, v.getVersao());
        assertTrue(configRepo.findByAtivaTrue().isPresent());
        var auditorias = auditoriaRepo.findAll();
        assertEquals(1, auditorias.size());
        assertEquals("sistema-demo", auditorias.get(0).getResponsavel());
        assertEquals(1, auditorias.get(0).getVersaoAtual());
        assertNull(auditorias.get(0).getVersaoAnterior());
        assertTrue(v.isValidada());
    }

    @Test
    void novaVersaoSubstituiAAtivaEMantemHistorico() {
        service.salvar(Fixtures.ler("config-valida.json"));
        var v2 = service.salvar(Fixtures.ler("config-valida.json"));
        assertEquals(2, v2.getVersao());
        assertEquals(2, configRepo.count());
        assertEquals(2, configRepo.findByAtivaTrue().orElseThrow().getVersao());
        assertEquals(2, auditoriaRepo.count());
        var ultima = auditoriaRepo.findAllByOrderByIdDesc().get(0);
        assertEquals(2, ultima.getVersaoAtual());
        assertEquals(1, ultima.getVersaoAnterior());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void salvamentosSimultaneosMantemUmaAtivaEAuditoria(boolean temVersaoAtiva) throws Exception {
        String conteudo = Fixtures.ler("config-valida.json");
        int primeiraVersao = 1;
        if (temVersaoAtiva) {
            primeiraVersao = service.salvar(conteudo).getVersao() + 1;
        }
        int ultimaVersao = primeiraVersao + 1;

        var inicio = new CyclicBarrier(2);
        Callable<Integer> salvar = () -> {
            inicio.await(10, TimeUnit.SECONDS);
            return service.salvar(conteudo).getVersao();
        };
        var executor = Executors.newFixedThreadPool(2);
        try {
            var resultados = executor.invokeAll(List.of(salvar, salvar), 20, TimeUnit.SECONDS);
            assertEquals(Set.of(primeiraVersao, ultimaVersao),
                    Set.of(resultados.get(0).get(), resultados.get(1).get()));
        } finally {
            executor.shutdownNow();
        }

        assertEquals(ultimaVersao, configRepo.count());
        assertEquals(ultimaVersao, configRepo.findByAtivaTrue().orElseThrow().getVersao());
        var auditorias = auditoriaRepo.findAllByOrderByIdDesc();
        assertEquals(ultimaVersao, auditorias.size());
        assertEquals(ultimaVersao, auditorias.get(0).getVersaoAtual());
        assertEquals(primeiraVersao, auditorias.get(0).getVersaoAnterior());
        assertEquals(primeiraVersao, auditorias.get(1).getVersaoAtual());
        assertEquals(temVersaoAtiva ? 1 : null, auditorias.get(1).getVersaoAnterior());
    }

    @Test
    void configInvalidaNuncaSubstituiAAtiva() {
        service.salvar(Fixtures.ler("mapeamento-mvp-sintetico.json"));
        var regraInvalida = """
            {"mapeamentos":[{"recurso":"Patient","toFHIR":[
              {"caminhoOrigem":"$.a","caminhoDestino":"birthDate","tipoConversao":"TRANSFORMACAO","parametroConversao":"inexistente","obrigatorio":false},
              {"caminhoOrigem":"$","caminhoDestino":"name[0].text","tipoConversao":"EXPRESSAO","parametroConversao":"(","obrigatorio":true}]}]}
            """;
        assertThrows(ConfigInvalidaException.class,
                () -> service.salvar(Fixtures.ler("config-invalida-semantica.json")));
        assertThrows(ConfigInvalidaException.class,
                () -> service.salvar(regraInvalida));
        assertThrows(ConfigSintaxeException.class,
                () -> service.salvar(Fixtures.ler("config-invalida-sintaxe.json")));
        assertEquals(1, configRepo.count());
        assertEquals(1, configRepo.findByAtivaTrue().orElseThrow().getVersao());
        assertEquals(1, auditoriaRepo.count());
    }

    @Test
    void falhaNaAuditoriaFazRollbackETudo() {
        service.salvar(Fixtures.ler("config-valida.json"));
        var modeloAntes = service.ativaComoModelo().orElseThrow();

        var alvo = AopTestUtils.getUltimateTargetObject(auditoriaService);
        doThrow(new IllegalStateException("falha simulada na auditoria"))
                .when((AuditoriaService) alvo).registrar(anyInt(), any());

        assertThrows(IllegalStateException.class,
                () -> service.salvar(Fixtures.ler("mapeamento-mvp-sintetico.json")));

        assertEquals(1, configRepo.count(), "nova versão não pode ter sido salva");
        assertEquals(1, configRepo.findByAtivaTrue().orElseThrow().getVersao(), "a anterior continua ativa");
        assertEquals(1, auditoriaRepo.count());
        assertSame(modeloAntes, service.ativaComoModelo().orElseThrow());
    }

    @Test
    void reutilizaModeloEmCacheNaMesmaVersaoEAtualizaImediatamenteNaTroca() {
        assertTrue(service.ativaComoModelo().isEmpty());

        service.salvar(Fixtures.ler("config-valida.json"));
        var v1Primeira = service.ativaComoModelo().orElseThrow();
        var v1Segunda = service.ativaComoModelo().orElseThrow();
        assertSame(v1Primeira, v1Segunda);

        service.salvar(Fixtures.ler("mapeamento-mvp-sintetico.json"));
        var v2Primeira = service.ativaComoModelo().orElseThrow();
        var v2Segunda = service.ativaComoModelo().orElseThrow();
        assertNotSame(v1Primeira, v2Primeira);
        assertSame(v2Primeira, v2Segunda);
        assertEquals(8, v2Primeira.mapeamentos().size());

        // Limpeza direta do banco deve invalidar imediatamente
        auditoriaRepo.deleteAll();
        configRepo.deleteAll();
        assertTrue(service.ativaComoModelo().isEmpty());

        // Nova inserção começando novamente em versao=1 (com novo id) não deve ler cache antigo
        service.salvar(Fixtures.ler("config-valida.json"));
        var v1Recriada = service.ativaComoModelo().orElseThrow();
        assertNotSame(v2Primeira, v1Recriada);
        assertEquals(1, v1Recriada.mapeamentos().size());
    }

    @Test
    void evitaReParseEConsultaDeConteudoEnquantoVersaoAtivaNaoMudar() {
        var parserSpy = spy(new ConfigParser());
        var repoMock = mock(ConfigVersaoRepository.class);
        var auditoriaMock = mock(AuditoriaService.class);
        var serviceUnit = new ConfigService(parserSpy, repoMock, auditoriaMock);

        String conteudoV1 = Fixtures.ler("config-valida.json");
        String conteudoV2 = Fixtures.ler("mapeamento-mvp-sintetico.json");
        var entidadeV1 = mock(ConfigVersaoEntity.class);
        when(entidadeV1.getId()).thenReturn(10L);
        when(entidadeV1.getVersao()).thenReturn(1);
        when(entidadeV1.getConteudo()).thenReturn(conteudoV1);

        var entidadeV2 = mock(ConfigVersaoEntity.class);
        when(entidadeV2.getId()).thenReturn(11L);
        when(entidadeV2.getVersao()).thenReturn(2);
        when(entidadeV2.getConteudo()).thenReturn(conteudoV2);

        when(repoMock.findVersaoAtiva())
                .thenReturn(Optional.of(new ConfigVersaoRepository.VersaoAtiva(10L, 1)));
        when(repoMock.findByAtivaTrue()).thenReturn(Optional.of(entidadeV1));

        var m1 = serviceUnit.ativaComoModelo().orElseThrow();
        var m2 = serviceUnit.ativaComoModelo().orElseThrow();
        var m3 = serviceUnit.ativaComoModelo().orElseThrow();
        assertSame(m1, m2);
        assertSame(m1, m3);
        verify(repoMock, times(3)).findVersaoAtiva();
        verify(repoMock, times(1)).findByAtivaTrue();
        verify(parserSpy, times(1)).parse(conteudoV1);

        // Troca dinâmica para versão 2 deve refletir imediatamente na chamada seguinte
        when(repoMock.findVersaoAtiva())
                .thenReturn(Optional.of(new ConfigVersaoRepository.VersaoAtiva(11L, 2)));
        when(repoMock.findByAtivaTrue()).thenReturn(Optional.of(entidadeV2));

        var m4 = serviceUnit.ativaComoModelo().orElseThrow();
        var m5 = serviceUnit.ativaComoModelo().orElseThrow();
        assertNotSame(m1, m4);
        assertSame(m4, m5);
        assertEquals(8, m4.mapeamentos().size());
        verify(repoMock, times(5)).findVersaoAtiva();
        verify(repoMock, times(2)).findByAtivaTrue();
        verify(parserSpy, times(1)).parse(conteudoV2);
    }
}
