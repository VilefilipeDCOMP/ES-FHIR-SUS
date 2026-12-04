package br.ufs.fhirsus.config;

import static org.junit.jupiter.api.Assertions.*;

import br.ufs.fhirsus.config.entity.AuditoriaMapeamentoEntity;
import br.ufs.fhirsus.config.entity.ConfigVersaoEntity;
import br.ufs.fhirsus.config.repository.AuditoriaMapeamentoRepository;
import br.ufs.fhirsus.config.repository.ConfigVersaoRepository;
import br.ufs.fhirsus.config.service.ConfigService;
import java.io.IOException;
import java.io.Reader;
import java.io.StringReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.ResourceProvider;
import org.flywaydb.core.api.resource.LoadableResource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.flyway.autoconfigure.FlywayConfigurationCustomizer;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:flyway_migration_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.flyway.enabled=true",
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.sql.init.mode=never"
})
class FlywayMigrationTest {

    private static final String INDICE_PARCIAL_POSTGRES =
            "CREATE UNIQUE INDEX ux_config_versao_ativa ON config_versao (ativa) WHERE ativa;";

    private static final String INDICE_EQUIVALENTE_H2 =
            "ALTER TABLE config_versao ADD COLUMN ux_ativa_guard BOOLEAN GENERATED ALWAYS AS (CASE WHEN ativa THEN TRUE ELSE NULL END);\n"
            + "CREATE UNIQUE INDEX ux_config_versao_ativa ON config_versao (ux_ativa_guard);";

    /**
     * H2 (mesmo em MODE=PostgreSQL) não suporta índice único parcial com cláusula WHERE.
     * Este customizer adapta apenas essa instrução da V1 em memória para preservar a semântica
     * de unicidade de linha ativa sem alterar o script SQL de produção.
     */
    @TestConfiguration
    static class H2PartialIndexFlywayConfig {
        @Bean
        FlywayConfigurationCustomizer h2PartialIndexCustomizer() {
            var resolver = new PathMatchingResourcePatternResolver();
            return configuration -> configuration.resourceProvider(new ResourceProvider() {
                @Override
                public LoadableResource getResource(String name) {
                    var res = resolver.getResource("classpath:db/migration/" + name);
                    return res.exists() ? toLoadable(res) : null;
                }

                @Override
                public Collection<LoadableResource> getResources(String prefix, String[] suffixes) {
                    try {
                        Resource[] resources = resolver.getResources("classpath:db/migration/*");
                        return Arrays.stream(resources)
                                .filter(r -> r.getFilename() != null
                                        && r.getFilename().startsWith(prefix)
                                        && Arrays.stream(suffixes).anyMatch(r.getFilename()::endsWith))
                                .map(this::toLoadable)
                                .toList();
                    } catch (IOException e) {
                        throw new UncheckedIOException(e);
                    }
                }

                private LoadableResource toLoadable(Resource resource) {
                    String filename = resource.getFilename();
                    return new LoadableResource() {
                        @Override
                        public Reader read() {
                            try (var in = resource.getInputStream()) {
                                String sql = new String(in.readAllBytes(), StandardCharsets.UTF_8);
                                if ("V1__config_e_auditoria.sql".equals(filename)) {
                                    if (!sql.contains(INDICE_PARCIAL_POSTGRES)) {
                                        throw new IllegalStateException(
                                                "Esperado índice parcial em V1__config_e_auditoria.sql");
                                    }
                                    sql = sql.replace(INDICE_PARCIAL_POSTGRES, INDICE_EQUIVALENTE_H2);
                                }
                                return new StringReader(sql);
                            } catch (IOException e) {
                                throw new UncheckedIOException(e);
                            }
                        }

                        @Override
                        public String getAbsolutePath() {
                            return "db/migration/" + filename;
                        }

                        @Override
                        public String getAbsolutePathOnDisk() {
                            return "db/migration/" + filename;
                        }

                        @Override
                        public String getFilename() {
                            return filename;
                        }

                        @Override
                        public String getRelativePath() {
                            return "db/migration/" + filename;
                        }
                    };
                }
            });
        }
    }

    @Autowired Flyway flyway;
    @Autowired JdbcTemplate jdbc;
    @Autowired ConfigVersaoRepository configRepo;
    @Autowired AuditoriaMapeamentoRepository auditoriaRepo;
    @Autowired ConfigService configService;
    @Autowired PlatformTransactionManager txManager;

    @BeforeEach
    void limpar() {
        auditoriaRepo.deleteAll();
        configRepo.deleteAll();
    }

    @Test
    void aplicouMigrationsV1AV4ComSucesso() {
        var info = flyway.info();
        var versoesAplicadas = Arrays.stream(info.applied())
                .map(migracao -> migracao.getVersion().getVersion())
                .toList();
        assertEquals(List.of("1", "2", "3", "4"), versoesAplicadas);
        assertEquals(0, info.pending().length);

        Integer tabelas = jdbc.queryForObject(
                "select count(*) from information_schema.tables "
                        + "where table_schema = 'public' "
                        + "and table_name in ('config_versao', 'auditoria_mapeamento', 'config_ativacao', "
                        + "'usuario', 'auditoria_transmissao')",
                Integer.class);
        assertEquals(5, tabelas);

        Integer indice = jdbc.queryForObject(
                "select count(*) from information_schema.indexes "
                        + "where table_schema = 'public' and index_name = 'ux_config_versao_ativa'",
                Integer.class);
        assertEquals(1, indice);

        Integer trava = jdbc.queryForObject(
                "select count(*) from config_ativacao where id = 1", Integer.class);
        assertEquals(1, trava);
    }

    @Test
    void validaConstraintsDeConfigVersaoEAuditoriaETrava() {
        var agora = LocalDateTime.now();
        var v1 = configRepo.saveAndFlush(new ConfigVersaoEntity(1, "{}", false, true, agora, "tester"));
        var v2 = configRepo.saveAndFlush(new ConfigVersaoEntity(2, "{}", false, true, agora, "tester"));
        configRepo.saveAndFlush(new ConfigVersaoEntity(3, "{}", true, true, agora, "tester"));

        assertEquals(2, v2.getVersao());

        assertThrows(DataIntegrityViolationException.class, () ->
                configRepo.saveAndFlush(new ConfigVersaoEntity(4, "{}", true, true, agora, "tester")));

        assertThrows(DataIntegrityViolationException.class, () ->
                configRepo.saveAndFlush(new ConfigVersaoEntity(1, "{}", false, true, agora, "tester")));

        assertThrows(DataIntegrityViolationException.class, () ->
                jdbc.update("insert into config_ativacao (id) values (2)"));

        assertThrows(DataIntegrityViolationException.class, () ->
                auditoriaRepo.saveAndFlush(new AuditoriaMapeamentoEntity(agora, 999, null, "tester")));

        assertThrows(DataIntegrityViolationException.class, () ->
                auditoriaRepo.saveAndFlush(new AuditoriaMapeamentoEntity(agora, v1.getVersao(), 999, "tester")));

        var aud = auditoriaRepo.saveAndFlush(
                new AuditoriaMapeamentoEntity(agora, v2.getVersao(), v1.getVersao(), "tester"));
        assertNotNull(aud.getId());
    }

    @Test
    void persisteComConfigServiceEBloqueioERollbackPreservaEstado() {
        var salva = configService.salvar(Fixtures.ler("config-valida.json"));
        assertEquals(1, salva.getVersao());
        assertEquals(1, configRepo.count());
        assertEquals(1, auditoriaRepo.count());

        var tx = new TransactionTemplate(txManager);
        Integer travaId = tx.execute(status -> configRepo.bloquearAtivacao());
        assertEquals(1, travaId);

        assertThrows(IllegalStateException.class, () -> tx.executeWithoutResult(status -> {
            configRepo.saveAndFlush(new ConfigVersaoEntity(
                    99, "{}", false, true, LocalDateTime.now(), "rollback-test"));
            throw new IllegalStateException("rollback simulado");
        }));

        assertEquals(1, configRepo.count());
        assertEquals(1, configRepo.findByAtivaTrue().orElseThrow().getVersao());
    }
}
