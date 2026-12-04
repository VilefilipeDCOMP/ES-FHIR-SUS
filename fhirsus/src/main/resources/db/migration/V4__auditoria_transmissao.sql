CREATE TABLE auditoria_transmissao (
    id                  UUID PRIMARY KEY,
    ocorrido_em         TIMESTAMP WITH TIME ZONE NOT NULL,
    versao_configuracao INTEGER REFERENCES config_versao (versao),
    status_http         INTEGER,
    etapa_falha         VARCHAR(24),
    codigo_falha        VARCHAR(32)
);

CREATE INDEX ix_auditoria_transmissao_ocorrido_em ON auditoria_transmissao (ocorrido_em, id);
