package br.ufs.fhirsus.auditoria;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty(name = "fhirsus.auditoria.descarte.habilitado", havingValue = "true")
class AgendamentoDescarteAuditoria {

    private static final Logger log = LoggerFactory.getLogger(AgendamentoDescarteAuditoria.class);
    private final JdbcTemplate jdbcDescarte;

    AgendamentoDescarteAuditoria(
            @Value("${AUDITORIA_DESCARTE_DB_URL}") String url,
            @Value("${AUDITORIA_DESCARTE_DB_USER}") String usuario,
            @Value("${AUDITORIA_DESCARTE_DB_PASSWORD}") String senha) {
        this.jdbcDescarte = new JdbcTemplate(new DriverManagerDataSource(url, usuario, senha));
    }

    @Scheduled(cron = "${fhirsus.auditoria.descarte.cron:0 15 3 * * *}", zone = "UTC")
    public void executar() {
        try {
            var resultado = jdbcDescarte.queryForMap("select * from public.expurgar_auditoria()");
            log.info("Descarte de auditoria concluído. mapeamentos={} transmissoes={}",
                    resultado.get("mapeamentos_removidos"), resultado.get("transmissoes_removidas"));
        } catch (DataAccessException falha) {
            log.warn("Falha no descarte de auditoria. tipo={}", falha.getClass().getSimpleName());
        }
    }
}
