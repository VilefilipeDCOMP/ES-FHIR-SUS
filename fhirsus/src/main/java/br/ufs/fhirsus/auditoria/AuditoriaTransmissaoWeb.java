package br.ufs.fhirsus.auditoria;

import br.ufs.fhirsus.auditoria.AuditoriaTransmissaoIndisponivelException.Momento;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Component
public class AuditoriaTransmissaoWeb implements HandlerInterceptor, WebMvcConfigurer {

    private static final Logger log = LoggerFactory.getLogger(AuditoriaTransmissaoWeb.class);
    private final EventoTransmissaoRepository eventos;

    AuditoriaTransmissaoWeb(EventoTransmissaoRepository eventos) {
        this.eventos = eventos;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/v1/clinical/requests");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        var tentativa = new TentativaTransmissao(this::registrarInicio, this::registrarSucesso);
        request.setAttribute(TentativaTransmissao.ATRIBUTO, tentativa);
        response.setHeader("X-Correlation-Id", tentativa.id().toString());
        return true;
    }

    private void registrarInicio(TentativaTransmissao tentativa) {
        salvarObrigatorio(new EventoTransmissao(tentativa), Momento.INICIO);
    }

    private void registrarSucesso(TentativaTransmissao tentativa) {
        var evento = new EventoTransmissao(tentativa);
        evento.concluir(HttpServletResponse.SC_OK, tentativa.etapa());
        salvarObrigatorio(evento, Momento.DESFECHO);
    }

    private void salvarObrigatorio(EventoTransmissao evento, Momento momento) {
        try {
            eventos.save(evento);
        } catch (RuntimeException falha) {
            log.warn("Falha na gravação da auditoria de transmissão. momento={} correlacao={}",
                    momento, evento.getId());
            throw new AuditoriaTransmissaoIndisponivelException(momento);
        }
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response,
                                Object handler, Exception excecao) {
        var tentativa = (TentativaTransmissao) request.getAttribute(TentativaTransmissao.ATRIBUTO);
        if (tentativa == null
                || tentativa.etapa() == TentativaTransmissao.Etapa.AUDITORIA_INICIAL
                || tentativa.etapa() == TentativaTransmissao.Etapa.AUDITORIA_FINAL) {
            return;
        }
        var evento = new EventoTransmissao(tentativa);
        int status = excecao != null && response.getStatus() < 400 ? 500 : response.getStatus();
        evento.concluir(status, tentativa.etapa());
        try {
            eventos.save(evento);
        } catch (RuntimeException falha) {
            log.warn("Falha ao concluir auditoria de transmissão. correlacao={}", tentativa.id());
        }
    }
}
