package br.ufs.fhirsus.seguranca;

import br.ufs.fhirsus.config.entity.PapelUsuario;
import br.ufs.fhirsus.dto.fhir.OperationOutcomeDto;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import tools.jackson.databind.json.JsonMapper;

@Configuration(proxyBeanMethods = false)
class SecurityConfig {

    private static final String CONFIGURACAO_API = "/api/config/**";
    private static final String AUDITORIA_API = "/api/auditoria";
    private static final String USUARIOS_API = "/api/usuarios/**";
    private static final String TRANSMISSOES_API = "/api/auditoria/transmissoes";

    @Bean
    @Order(1)
    SecurityFilterChain rotasAdministrativas(HttpSecurity http, JsonMapper json) {
        AuthenticationEntryPoint naoAutenticado = (request, response, exception) -> {
            if (!"XMLHttpRequest".equals(request.getHeader("X-Requested-With"))) {
                response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Basic realm=\"FHIR SUS+\", charset=\"UTF-8\"");
            }
            responderErro(response, json, HttpServletResponse.SC_UNAUTHORIZED,
                    "login", "Credenciais ausentes ou inválidas");
        };
        AccessDeniedHandler acessoNegado = acessoNegado(json);

        var tokensCsrf = new CookieCsrfTokenRepository();
        tokensCsrf.setCookieCustomizer(cookie -> cookie.sameSite("Strict"));
        // Valida o token após autenticar e autorizar, para manter 401 nas requisições sem credencial.
        CsrfFilter csrf = new CsrfFilter(tokensCsrf);
        csrf.setAccessDeniedHandler(acessoNegado);

        return semSessao(http)
                .securityMatcher("/api/config", CONFIGURACAO_API,
                         AUDITORIA_API, TRANSMISSOES_API, USUARIOS_API, "/api/auth/me")
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(AUDITORIA_API, TRANSMISSOES_API, USUARIOS_API).hasAuthority(PapelUsuario.ADMINISTRADOR.name())
                        .anyRequest().hasAnyAuthority(PapelUsuario.ADMINISTRADOR.name(), PapelUsuario.EDITOR.name()))
                .httpBasic(basic -> basic.authenticationEntryPoint(naoAutenticado))
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint(naoAutenticado)
                        .accessDeniedHandler(acessoNegado))
                .addFilterAfter(csrf, AuthorizationFilter.class)
                .build();
    }

    @Bean
    SecurityFilterChain demaisRotas(HttpSecurity http, JsonMapper json) {
        return semSessao(http)
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers("/api/v1/**", "/mock/**", "/actuator/health", "/openapi.yaml").permitAll()
                        .anyRequest().denyAll())
                .exceptionHandling(errors -> errors.authenticationEntryPoint((request, response, exception) ->
                        responderErro(response, json, HttpServletResponse.SC_FORBIDDEN,
                                "forbidden", "Acesso negado")))
                .build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    private static HttpSecurity semSessao(HttpSecurity http) {
        return http
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .csrf(AbstractHttpConfigurer::disable);
    }

    private static AccessDeniedHandler acessoNegado(JsonMapper json) {
        return (request, response, exception) -> responderErro(response, json, HttpServletResponse.SC_FORBIDDEN,
                "forbidden", "Acesso negado");
    }

    private static void responderErro(HttpServletResponse response, JsonMapper json, int status,
                                      String codigo, String mensagem) throws IOException {
        response.setStatus(status);
        response.setContentType("application/fhir+json");
        json.writeValue(response.getOutputStream(), OperationOutcomeDto.of("error", codigo, mensagem, null));
    }
}
