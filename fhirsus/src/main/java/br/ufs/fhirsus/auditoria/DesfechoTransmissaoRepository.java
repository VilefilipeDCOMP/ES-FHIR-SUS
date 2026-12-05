package br.ufs.fhirsus.auditoria;

import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
class DesfechoTransmissaoRepository {

    private final JdbcTemplate jdbc;

    DesfechoTransmissaoRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void concluir(EventoTransmissao evento) {
        Boolean atualizou = jdbc.execute((ConnectionCallback<Boolean>) conexao -> {
            if ("PostgreSQL".equals(conexao.getMetaData().getDatabaseProductName())) {
                try (var comando = conexao.prepareStatement(
                        "select public.concluir_auditoria_transmissao(?, ?, ?, ?)")) {
                    comando.setObject(1, evento.getId());
                    parametrosDoDesfecho(comando, evento, 2);
                    try (var resultado = comando.executeQuery()) {
                        return resultado.next() && resultado.getBoolean(1);
                    }
                }
            }

            try (var comando = conexao.prepareStatement("""
                    update auditoria_transmissao
                       set status_http = ?, etapa_falha = ?, codigo_falha = ?, ocorrido_em = ?
                     where id = ? and status_http is null
                    """)) {
                parametrosDoDesfecho(comando, evento, 1);
                comando.setObject(4, OffsetDateTime.ofInstant(evento.getOcorridoEm(), ZoneOffset.UTC));
                comando.setObject(5, evento.getId());
                return comando.executeUpdate() == 1;
            }
        });
        if (!Boolean.TRUE.equals(atualizou)) {
            throw new DataIntegrityViolationException("A tentativa não está pendente.");
        }
    }

    private static void parametrosDoDesfecho(PreparedStatement comando, EventoTransmissao evento, int inicio)
            throws SQLException {
        comando.setInt(inicio, evento.getStatusHttp());
        comando.setString(inicio + 1, evento.getEtapaFalha() == null ? null : evento.getEtapaFalha().name());
        comando.setString(inicio + 2, evento.getCodigoFalha() == null ? null : evento.getCodigoFalha().name());
    }
}
