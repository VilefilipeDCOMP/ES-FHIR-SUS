package br.ufs.fhirsus.config.service;

import br.ufs.fhirsus.config.entity.AuditoriaMapeamentoEntity;
import br.ufs.fhirsus.config.repository.AuditoriaMapeamentoRepository;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuditoriaService {

    private final AuditoriaMapeamentoRepository repository;
    private final String responsavel;

    public AuditoriaService(AuditoriaMapeamentoRepository repository,
                            @Value("${fhirsus.auditoria.usuario-fixo:sistema-demo}") String responsavel) {
        this.repository = repository;
        this.responsavel = responsavel;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void registrar(int versaoAtual, Integer versaoAnterior) {
        repository.save(new AuditoriaMapeamentoEntity(
                LocalDateTime.now(ZoneOffset.UTC), versaoAtual, versaoAnterior, responsavelAtual()));
    }

    public String responsavelAtual() {
        Authentication autenticacao = SecurityContextHolder.getContext().getAuthentication();
        if (autenticacao == null || !autenticacao.isAuthenticated()
                || autenticacao instanceof AnonymousAuthenticationToken) {
            return responsavel;
        }
        return autenticacao.getName();
    }
}
