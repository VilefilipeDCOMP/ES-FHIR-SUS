package br.ufs.fhirsus.config.service;

import br.ufs.fhirsus.map.MapeamentoConfig;
import br.ufs.fhirsus.map.MotorConversao;
import br.ufs.fhirsus.config.domain.*;
import br.ufs.fhirsus.config.entity.ConfigVersaoEntity;
import br.ufs.fhirsus.config.repository.ConfigVersaoRepository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.node.ObjectNode;

@RequiredArgsConstructor
@Service
public class ConfigService {

    private final ConfigParser parser = new ConfigParser();
    private final ConfigValidator validator = new ConfigValidator();
    private final MotorConversao motor = new MotorConversao();
    private final ConfigVersaoRepository repository;
    private final AuditoriaService auditoria;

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
        MapeamentoConfig config = validar(conteudo);

        repository.bloquearAtivacao();
        Optional<ConfigVersaoEntity> anterior = repository.findByAtivaTrue();
        Integer versaoAnterior = anterior.map(ConfigVersaoEntity::getVersao).orElse(null);
        anterior.ifPresent(a -> {
            a.setAtiva(false);
            repository.saveAndFlush(a);
        });

        int versao = repository.maiorVersao() + 1;
        ConfigVersaoEntity nova = repository.save(new ConfigVersaoEntity(
                versao, conteudo, true, true, LocalDateTime.now(), auditoria.responsavelAtual()));

        auditoria.registrar(versao, versaoAnterior);
        return nova;
    }

    @Transactional(readOnly = true)
    public Optional<ConfigVersaoEntity> ativa() {
        return repository.findByAtivaTrue();
    }

    @Transactional(readOnly = true)
    public List<ConfigVersaoEntity> versoes() {
        return repository.findAllByOrderByVersaoDesc();
    }

    // A consulta única dispensa uma transação cujo rollback poderia mascarar a perda de conexão.
    public Optional<MapeamentoConfig> ativaComoModelo() {
        return repository.findByAtivaTrue().map(v -> parser.parse(v.getConteudo()));
    }
}
