\set ON_ERROR_STOP on

BEGIN;

GRANT USAGE ON SCHEMA public TO :"gateway_role", :"descarte_role";

REVOKE ALL ON TABLE public.auditoria_mapeamento, public.auditoria_transmissao, public.auditoria_descarte
    FROM :"gateway_role", :"descarte_role";
REVOKE ALL ON FUNCTION public.concluir_auditoria_transmissao(uuid, integer, varchar, varchar),
                       public.expurgar_auditoria()
    FROM :"gateway_role", :"descarte_role";

GRANT SELECT, INSERT, UPDATE ON TABLE public.config_versao TO :"gateway_role";
GRANT SELECT, UPDATE ON TABLE public.config_ativacao TO :"gateway_role";
GRANT SELECT, INSERT ON TABLE public.usuario, public.auditoria_mapeamento, public.auditoria_transmissao
    TO :"gateway_role";
GRANT UPDATE ON TABLE public.usuario TO :"gateway_role";
GRANT USAGE ON SEQUENCE public.config_versao_id_seq, public.auditoria_mapeamento_id_seq, public.usuario_id_seq
    TO :"gateway_role";
GRANT EXECUTE ON FUNCTION public.concluir_auditoria_transmissao(uuid, integer, varchar, varchar)
    TO :"gateway_role";
GRANT EXECUTE ON FUNCTION public.expurgar_auditoria() TO :"descarte_role";

COMMIT;
