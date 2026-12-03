package br.ufs.fhirsus.client;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.net.URI;

/**
 * Propriedades de configuração do cliente HTTP para o laboratório legado.
 * Atende ao requisito de timeout configurável (RF016 / Issue API-03).
 */
@Component
@ConfigurationProperties(prefix = "lab.client")
public class LabClientProperties {

    private static final int TIMEOUT_MAXIMO_MS = 30_000;

    private String baseUrl = "http://localhost:8080/mock/lab";
    private int timeoutMs = 5000;

    public LabClientProperties() {}

    public LabClientProperties(String baseUrl, int timeoutMs) {
        setBaseUrl(baseUrl);
        setTimeoutMs(timeoutMs);
    }

    public String getBaseUrl() {
        return baseUrl;
    }

    public void setBaseUrl(String baseUrl) {
        if (baseUrl == null || baseUrl.isBlank()) {
            throw new IllegalArgumentException("lab.client.base-url não pode ser nulo ou em branco");
        }
        String normalizada = baseUrl.trim();
        URI uri;
        try {
            uri = URI.create(normalizada);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("lab.client.base-url inválida", e);
        }
        String scheme = uri.getScheme();
        if (scheme == null
                || (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme))
                || uri.getHost() == null
                || uri.getHost().isBlank()) {
            throw new IllegalArgumentException("lab.client.base-url deve ser uma URL HTTP/HTTPS válida");
        }
        this.baseUrl = normalizada;
    }

    public int getTimeoutMs() {
        return timeoutMs;
    }

    public void setTimeoutMs(int timeoutMs) {
        if (timeoutMs <= 0) {
            throw new IllegalArgumentException("lab.client.timeout-ms deve ser maior que 0 ms");
        }
        if (timeoutMs > TIMEOUT_MAXIMO_MS) {
            throw new IllegalArgumentException("lab.client.timeout-ms deve ser de no máximo 30000 ms");
        }
        this.timeoutMs = timeoutMs;
    }
}
