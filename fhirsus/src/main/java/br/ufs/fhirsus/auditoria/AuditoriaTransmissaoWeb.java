package br.ufs.fhirsus.auditoria;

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
        var tentativa = new TentativaTransmissao(this::registrarInicio);
        request.setAttribute(TentativaTransmissao.ATRIBUTO, tentativa);
        response.setHeader("X-Correlation-Id", tentativa.id().toString());
        return true;
    }

    private void registrarInicio(TentativaTransmissao tentativa) {
        try {
            eventos.save(new EventoTransmissao(tentativa));
        } catch (RuntimeException falha) {
            log.warn("Falha ao iniciar auditoria de transmissão. correlacao={}", tentativa.id());
            throw new AuditoriaTransmissaoIndisponivelException();
        }
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response,
                                Object handler, Exception excecao) {
        var tentativa = (TentativaTransmissao) request.getAttribute(TentativaTransmissao.ATRIBUTO);
        if (tentativa == null || tentativa.etapa() == TentativaTransmissao.Etapa.AUDITORIA_INICIAL) {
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
