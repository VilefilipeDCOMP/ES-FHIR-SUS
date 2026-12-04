package br.ufs.fhirsus.config.service;

import br.ufs.fhirsus.map.MapeamentoConfig;
import br.ufs.fhirsus.map.MotorConversao;
import br.ufs.fhirsus.config.domain.*;
import br.ufs.fhirsus.config.entity.ConfigVersaoEntity;
import br.ufs.fhirsus.config.repository.ConfigVersaoRepository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.node.ObjectNode;

@Service
public class ConfigService {

    private final ConfigParser parser;
    private final ConfigValidator validator = new ConfigValidator();
    private final MotorConversao motor = new MotorConversao();
    private final ConfigVersaoRepository repository;
    private final AuditoriaService auditoria;
    private final AtomicReference<ModeloAtivoEmCache> cacheAtivo =
            new AtomicReference<>(ModeloAtivoEmCache.vazio());

    @Autowired
    public ConfigService(ConfigVersaoRepository repository, AuditoriaService auditoria) {
        this(new ConfigParser(), repository, auditoria);
    }

    public ConfigService(ConfigParser parser, ConfigVersaoRepository repository, AuditoriaService auditoria) {
        this.parser = parser;
        this.repository = repository;
        this.auditoria = auditoria;
    }

    public record ConfiguracaoAtiva(Integer versao, MapeamentoConfig modelo) {}

    private record ModeloAtivoEmCache(Long id, Integer versao, MapeamentoConfig modelo) {
        private static ModeloAtivoEmCache vazio() {
            return new ModeloAtivoEmCache(null, null, null);
        }
    }

    public MapeamentoConfig validar(String conteudo) {
        return validarModelo(parser.parse(conteudo));
    }

    public ObjectNode testar(String conteudo) {
        RequisicaoTesteConversao requisicao = parser.parseTeste(conteudo);
        validarModelo(requisicao.config());
        return motor.converter(
                requisicao.exemploJson(),
                requisicao.recurso(),
                requisicao.sentido(),
                requisicao.config());
    }

    private MapeamentoConfig validarModelo(MapeamentoConfig config) {
        List<ErroValidacao> erros = validator.validar(config);
        if (!erros.isEmpty()) {
            throw new ConfigInvalidaException(erros);
        }
        return config;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ConfigVersaoEntity salvar(String conteudo) {
        validar(conteudo);

        repository.bloquearAtivacao();
        Optional<ConfigVersaoEntity> anterior = repository.findByAtivaTrue();
        Integer versaoAnterior = anterior.map(ConfigVersaoEntity::getVersao).orElse(null);
        anterior.ifPresent(this::desativar);

        int versao = repository.maiorVersao() + 1;
        ConfigVersaoEntity nova = repository.save(new ConfigVersaoEntity(
                versao, conteudo, true, true, LocalDateTime.now(), auditoria.responsavelAtual()));

        auditoria.registrar(versao, versaoAnterior);
        return nova;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Optional<ConfigVersaoEntity> reativar(int versao) {
        repository.bloquearAtivacao();
        var historica = repository.findByVersao(versao);
        if (historica.isEmpty() || historica.get().isAtiva()) {
            return historica;
        }

        ConfigVersaoEntity alvo = historica.get();
        validar(alvo.getConteudo());
        var anterior = repository.findByAtivaTrue();
        anterior.ifPresent(this::desativar);
        alvo.setAtiva(true);
        auditoria.registrar(versao, anterior.map(ConfigVersaoEntity::getVersao).orElse(null));
        return historica;
    }

    private void desativar(ConfigVersaoEntity versao) {
        versao.setAtiva(false);
        repository.saveAndFlush(versao);
    }

    @Transactional(readOnly = true)
    public Optional<ConfigVersaoEntity> ativa() {
        return repository.findByAtivaTrue();
    }

    @Transactional(readOnly = true)
    public List<ConfigVersaoEntity> versoes() {
        return repository.findAllByOrderByVersaoDesc();
    }

    // Consultas sem transação evitam mascarar falhas de conexão durante o rollback.
    public Optional<MapeamentoConfig> ativaComoModelo() {
        return ativaVersionada().map(ConfiguracaoAtiva::modelo);
    }

    public Optional<ConfiguracaoAtiva> ativaVersionada() {
        ModeloAtivoEmCache atual = cacheAtivo.get();
        var versaoAtiva = repository.findVersaoAtiva(atual.id(), atual.versao());
        if (versaoAtiva.isEmpty()) {
            // Cada ausência recebe uma referência própria para o CAS detectar a invalidação.
            cacheAtivo.compareAndSet(atual, ModeloAtivoEmCache.vazio());
            return Optional.empty();
        }

        ConfigVersaoRepository.VersaoAtiva ativa = versaoAtiva.get();
        if (Objects.equals(atual.id(), ativa.id())
                && Objects.equals(atual.versao(), ativa.versao())) {
            return Optional.of(new ConfiguracaoAtiva(ativa.versao(), atual.modelo()));
        }

        MapeamentoConfig modelo = parser.parse(ativa.conteudo());
        // Outra leitura pode ter atualizado o cache enquanto esta consulta estava em andamento.
        cacheAtivo.compareAndSet(atual, new ModeloAtivoEmCache(ativa.id(), ativa.versao(), modelo));
        return Optional.of(new ConfiguracaoAtiva(ativa.versao(), modelo));
    }
}
