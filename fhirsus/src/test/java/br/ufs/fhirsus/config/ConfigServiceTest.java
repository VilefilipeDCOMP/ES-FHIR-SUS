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

import br.ufs.fhirsus.ConfiguracaoSinteticaTeste;
import br.ufs.fhirsus.config.domain.*;
import br.ufs.fhirsus.config.repository.AuditoriaMapeamentoRepository;
import br.ufs.fhirsus.config.repository.ConfigVersaoRepository;
import br.ufs.fhirsus.config.repository.ConfigVersaoRepository.VersaoAtiva;
import br.ufs.fhirsus.config.service.AuditoriaService;
import br.ufs.fhirsus.config.service.ConfigService;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.util.AopTestUtils;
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
        service.salvar(ConfiguracaoSinteticaTeste.conteudo());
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
                () -> service.salvar(ConfiguracaoSinteticaTeste.conteudo()));

        assertEquals(1, configRepo.count(), "nova versão não pode ter sido salva");
        assertEquals(1, configRepo.findByAtivaTrue().orElseThrow().getVersao(), "a anterior continua ativa");
        assertEquals(1, auditoriaRepo.count());
        assertSame(modeloAntes, service.ativaComoModelo().orElseThrow());
    }

    @Test
    void falhaNaAuditoriaDaReativacaoPreservaAVersaoAtiva() {
        var antiga = service.salvar(Fixtures.ler("config-valida.json"));
        var atual = service.salvar(ConfiguracaoSinteticaTeste.conteudo());
        var modeloAntes = service.ativaComoModelo().orElseThrow();

        AuditoriaService alvo = AopTestUtils.getUltimateTargetObject(auditoriaService);
        doThrow(new IllegalStateException("falha simulada na auditoria"))
                .when(alvo).registrar(antiga.getVersao(), atual.getVersao());

        assertThrows(IllegalStateException.class, () -> service.reativar(antiga.getVersao()));

        assertEquals(2, configRepo.count());
        assertEquals(2, auditoriaRepo.count());
        assertEquals(atual.getId(), configRepo.findByAtivaTrue().orElseThrow().getId());
        assertFalse(configRepo.findById(antiga.getId()).orElseThrow().isAtiva());
        assertSame(modeloAntes, service.ativaComoModelo().orElseThrow());
    }

    @Test
    void reutilizaModeloEmCacheNaMesmaVersaoEAtualizaImediatamenteNaTroca() {
        assertTrue(service.ativaComoModelo().isEmpty());

        var entidadeV1 = service.salvar(Fixtures.ler("config-valida.json"));
        var v1Primeira = service.ativaComoModelo().orElseThrow();
        var v1Segunda = service.ativaComoModelo().orElseThrow();
        assertSame(v1Primeira, v1Segunda);
        assertNull(configRepo.findVersaoAtiva(entidadeV1.getId(), entidadeV1.getVersao())
                .orElseThrow().conteudo());

        var entidadeV2 = service.salvar(ConfiguracaoSinteticaTeste.conteudo());
        var v2Primeira = service.ativaComoModelo().orElseThrow();
        var v2Segunda = service.ativaComoModelo().orElseThrow();
        assertNotSame(v1Primeira, v2Primeira);
        assertSame(v2Primeira, v2Segunda);
        assertEquals(8, v2Primeira.mapeamentos().size());

        var reativada = service.reativar(entidadeV1.getVersao()).orElseThrow();
        assertEquals(entidadeV1.getId(), reativada.getId());
        assertEquals(2, configRepo.count());

        var v1Reativada = service.ativaComoModelo().orElseThrow();
        assertTrue(entidadeV1.getId() < entidadeV2.getId());
        assertEquals(1, v1Reativada.mapeamentos().size());
        assertSame(v1Reativada, service.ativaComoModelo().orElseThrow());

        // Limpeza direta do banco deve invalidar imediatamente
        auditoriaRepo.deleteAll();
        configRepo.deleteAll();
        assertTrue(service.ativaComoModelo().isEmpty());

        // Nova inserção começando novamente em versao=1 (com novo id) não deve ler cache antigo
        service.salvar(Fixtures.ler("config-valida.json"));
        var v1Recriada = service.ativaComoModelo().orElseThrow();
        assertNotSame(v1Reativada, v1Recriada);
        assertEquals(1, v1Recriada.mapeamentos().size());
    }

    @Test
    void leituraConcorrenteAtrasadaPreservaModeloDaReativacaoNoCache() throws Exception {
        var parserSpy = spy(new ConfigParser());
        var repoMock = mock(ConfigVersaoRepository.class);
        var auditoriaMock = mock(AuditoriaService.class);
        var serviceUnit = new ConfigService(parserSpy, repoMock, auditoriaMock);

        String conteudoV1 = Fixtures.ler("config-valida.json");
        String conteudoV2 = ConfiguracaoSinteticaTeste.conteudo();
        var leituraV2Iniciada = new CountDownLatch(1);
        var liberarLeituraV2 = new CountDownLatch(1);
        when(repoMock.findVersaoAtiva(null, null)).thenAnswer(invocacao -> {
            leituraV2Iniciada.countDown();
            assertTrue(liberarLeituraV2.await(10, TimeUnit.SECONDS));
            return Optional.of(new VersaoAtiva(11L, 2, conteudoV2));
        }).thenReturn(Optional.of(new VersaoAtiva(10L, 1, conteudoV1)));
        when(repoMock.findVersaoAtiva(10L, 1)).thenReturn(Optional.of(new VersaoAtiva(10L, 1, null)));

        var executor = Executors.newSingleThreadExecutor();
        try {
            var leituraV2 = executor.submit(serviceUnit::ativaComoModelo);
            assertTrue(leituraV2Iniciada.await(10, TimeUnit.SECONDS));
            var modeloReativado = serviceUnit.ativaComoModelo().orElseThrow();
            assertEquals(1, modeloReativado.mapeamentos().size());

            liberarLeituraV2.countDown();
            assertEquals(8, leituraV2.get(10, TimeUnit.SECONDS).orElseThrow().mapeamentos().size());
            assertSame(modeloReativado, serviceUnit.ativaComoModelo().orElseThrow());
        } finally {
            liberarLeituraV2.countDown();
            executor.shutdownNow();
        }

        verify(parserSpy, times(1)).parse(conteudoV1);
        verify(parserSpy, times(1)).parse(conteudoV2);
    }
}
