package br.ufs.fhirsus.auditoria;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "auditoria_transmissao")
class EventoTransmissao {

    enum CodigoFalha {
        ENTRADA_INVALIDA,
        FALHA_CONVERSAO,
        CONFIGURACAO_INDISPONIVEL,
        LABORATORIO_INDISPONIVEL,
        TIMEOUT_LABORATORIO,
        ERRO_INTERNO
    }

    @Id
    private UUID id;

    @Column(name = "ocorrido_em", nullable = false)
    private Instant ocorridoEm;

    @Column(name = "versao_configuracao")
    private Integer versaoConfiguracao;

    @Column(name = "status_http")
    private Integer statusHttp;

    @Enumerated(EnumType.STRING)
    @Column(name = "etapa_falha", length = 24)
    private TentativaTransmissao.Etapa etapaFalha;

    @Enumerated(EnumType.STRING)
    @Column(name = "codigo_falha", length = 32)
    private CodigoFalha codigoFalha;

    EventoTransmissao(TentativaTransmissao tentativa) {
        id = tentativa.id();
        ocorridoEm = tentativa.ocorridoEm();
        versaoConfiguracao = tentativa.versaoConfiguracao();
    }

    void concluir(int status, TentativaTransmissao.Etapa etapa) {
        ocorridoEm = Instant.now();
        statusHttp = status;
        if (status >= 400) {
            etapaFalha = etapa;
            codigoFalha = switch (status) {
                case 400 -> CodigoFalha.ENTRADA_INVALIDA;
                case 422 -> etapa == TentativaTransmissao.Etapa.VALIDACAO_ENTRADA
                        ? CodigoFalha.ENTRADA_INVALIDA : CodigoFalha.FALHA_CONVERSAO;
                case 502 -> CodigoFalha.LABORATORIO_INDISPONIVEL;
                case 503 -> CodigoFalha.CONFIGURACAO_INDISPONIVEL;
                case 504 -> CodigoFalha.TIMEOUT_LABORATORIO;
                default -> CodigoFalha.ERRO_INTERNO;
            };
        }
    }
}
