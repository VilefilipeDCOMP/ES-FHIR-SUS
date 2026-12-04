import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AcessoNegadoError,
  NaoAutenticadoError,
  type AuthGateway,
} from '../../services/authApi';
import type {
  IdentidadeUsuario,
  MetadadosPaginacao,
  RegistroAuditoriaConfig,
  RegistroAuditoriaTransmissao,
} from '../../types/ui';

type TipoAuditoria = 'CONFIGURACAO' | 'TRANSMISSOES';

interface Props {
  gateway: AuthGateway;
  identidade: IdentidadeUsuario | null;
}

function classeStatusHttp(status: number | null): string {
  if (status === null) {
    return 'border-slate-200 bg-slate-100 text-slate-700';
  }
  if (status >= 400) {
    return 'border-red-200 bg-red-50 text-red-800';
  }
  return 'border-emerald-200 bg-emerald-50 text-emerald-800';
}

export function AuditPanel({ gateway, identidade }: Props) {
  const [tipo, setTipo] = useState<TipoAuditoria>('CONFIGURACAO');
  const [registrosConfig, setRegistrosConfig] = useState<RegistroAuditoriaConfig[]>([]);
  const [registrosTransmissoes, setRegistrosTransmissoes] = useState<
    RegistroAuditoriaTransmissao[]
  >([]);
  const [paginaTransmissoes, setPaginaTransmissoes] = useState(0);
  const [paginacaoTransmissoes, setPaginacaoTransmissoes] = useState<MetadadosPaginacao | null>(
    null
  );
  const [carregando, setCarregando] = useState(false);
  const [acessoNegado, setAcessoNegado] = useState<string | null>(null);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const versaoConsultaRef = useRef(0);

  const carregar = useCallback(async () => {
    if (!gateway.modoAutenticacaoAtivo) return;
    const geracao = ++versaoConsultaRef.current;

    setCarregando(true);
    setAcessoNegado(null);
    setErroGeral(null);

    try {
      if (tipo === 'CONFIGURACAO') {
        const lista = await gateway.consultarAuditoria();
        if (geracao !== versaoConsultaRef.current) return;
        setRegistrosConfig(lista);
      } else {
        const resultado = await gateway.consultarTransmissoes(paginaTransmissoes);
        if (geracao !== versaoConsultaRef.current) return;
        setRegistrosTransmissoes(resultado.content);
        setPaginacaoTransmissoes(resultado.page);
      }
    } catch (err: unknown) {
      if (geracao !== versaoConsultaRef.current) return;
      if (err instanceof AcessoNegadoError) {
        if (tipo === 'CONFIGURACAO') setRegistrosConfig([]);
        else {
          setRegistrosTransmissoes([]);
          setPaginacaoTransmissoes(null);
        }
        setAcessoNegado(err.message);
      } else if (err instanceof NaoAutenticadoError) {
        if (tipo === 'CONFIGURACAO') setRegistrosConfig([]);
        else {
          setRegistrosTransmissoes([]);
          setPaginacaoTransmissoes(null);
        }
      } else {
        setErroGeral('Não foi possível consultar os registros de auditoria no servidor.');
      }
    } finally {
      if (geracao === versaoConsultaRef.current) {
        setCarregando(false);
      }
    }
  }, [gateway, tipo, paginaTransmissoes]);

  useEffect(() => {
    void carregar();
    return () => {
      versaoConsultaRef.current += 1;
    };
  }, [carregar]);

  if (!gateway.modoAutenticacaoAtivo) {
    return (
      <section className="mapping-surface space-y-2 p-5">
        <h1 className="text-lg font-bold text-slate-900">Auditoria de Configuração</h1>
        <p className="mapping-help">
          Modo de demonstração local ativo (<code>VITE_USE_MOCK_API=true</code>). Conecte ao
          servidor Spring Boot para consultar a trilha de auditoria protegida por papel.
        </p>
      </section>
    );
  }

  const registrosAtuaisVazios =
    tipo === 'CONFIGURACAO'
      ? registrosConfig.length === 0
      : registrosTransmissoes.length === 0;

  return (
    <section className="space-y-4">
      <header className="mapping-surface space-y-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900 sm:text-[22px]">
              {tipo === 'CONFIGURACAO'
                ? 'Auditoria de Configuração'
                : 'Auditoria de Transmissões Clínicas'}
            </h1>
            <p className="mapping-help">
              {tipo === 'CONFIGURACAO' ? (
                <>
                  Histórico de ativações de versões de mapeamento registrado pelo servidor (
                  <code>GET /api/auditoria</code>).
                </>
              ) : (
                <>
                  Histórico de transmissões clínicas registrado pelo servidor (
                  <code>GET /api/auditoria/transmissoes</code>).
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={carregando}
            onClick={() => void carregar()}
            className="mapping-button"
          >
            {carregando ? 'Atualizando...' : 'Atualizar'}
          </button>
        </div>

        <div
          role="group"
          aria-label="Tipo de auditoria"
          className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1"
        >
          <button
            type="button"
            aria-pressed={tipo === 'CONFIGURACAO'}
            onClick={() => setTipo('CONFIGURACAO')}
            className="rounded-md px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-xs sm:text-sm"
          >
            Versões de configuração
          </button>
          <button
            type="button"
            aria-pressed={tipo === 'TRANSMISSOES'}
            onClick={() => {
              if (tipo !== 'TRANSMISSOES') {
                setPaginaTransmissoes(0);
                setTipo('TRANSMISSOES');
              }
            }}
            className="rounded-md px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-xs sm:text-sm"
          >
            Transmissões clínicas
          </button>
        </div>
      </header>

      {acessoNegado && (
        <div
          role="alert"
          className="mapping-surface border-red-200 bg-red-50 p-5 text-red-900 space-y-1.5"
        >
          <h2 className="text-base font-bold text-red-900">
            Acesso negado pelo servidor (HTTP 403)
          </h2>
          <p className="text-sm leading-relaxed">{acessoNegado}</p>
          {identidade && (
            <p className="text-xs text-red-800">
              Usuário autenticado: <code>{identidade.usuario}</code> ({identidade.papel}). A
              consulta de auditoria é restrita ao papel <code>ADMINISTRADOR</code>.
            </p>
          )}
        </div>
      )}

      {erroGeral && (
        <div
          role="alert"
          className="mapping-surface border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {erroGeral}
        </div>
      )}

      {!acessoNegado && !erroGeral && (
        <div className="mapping-surface overflow-x-auto">
          {carregando && registrosAtuaisVazios ? (
            <p className="p-5 text-sm text-slate-600">
              {tipo === 'CONFIGURACAO'
                ? 'Carregando registros de auditoria...'
                : 'Carregando registros de transmissões clínicas...'}
            </p>
          ) : registrosAtuaisVazios ? (
            <p className="p-5 text-sm text-slate-600">
              {tipo === 'CONFIGURACAO'
                ? 'Nenhum registro de auditoria encontrado no servidor.'
                : 'Nenhuma transmissão clínica registrada no servidor.'}
            </p>
          ) : tipo === 'CONFIGURACAO' ? (
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-3">Data e hora</th>
                  <th className="px-4 py-3">Versão ativada</th>
                  <th className="px-4 py-3">Versão anterior</th>
                  <th className="px-4 py-3">Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {registrosConfig.map((item, idx) => (
                  <tr
                    key={`${item.datahora}-${item.versaoAtual}-${idx}`}
                    className="hover:bg-slate-50"
                  >
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700">
                      {item.datahora}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      v{item.versaoAtual}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {item.versaoAnterior !== null ? `v${item.versaoAnterior}` : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <code>{item.responsavel}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-3">Ocorrido em</th>
                  <th className="px-4 py-3">Correlação</th>
                  <th className="px-4 py-3">Versão</th>
                  <th className="px-4 py-3">Status HTTP</th>
                  <th className="px-4 py-3">Etapa da falha</th>
                  <th className="px-4 py-3">Código da falha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {registrosTransmissoes.map((item, idx) => (
                  <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700">
                      {item.ocorridoEm}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700">
                      <code>{item.id}</code>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {item.versaoConfiguracao !== null ? `v${item.versaoConfiguracao}` : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      {item.statusHttp !== null ? (
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${classeStatusHttp(
                            item.statusHttp
                          )}`}
                        >
                          {item.statusHttp}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {item.etapaFalha ? <code>{item.etapaFalha}</code> : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {item.codigoFalha ? <code>{item.codigoFalha}</code> : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tipo === 'TRANSMISSOES' &&
        !acessoNegado &&
        !erroGeral &&
        paginacaoTransmissoes !== null &&
        (registrosTransmissoes.length > 0 || paginacaoTransmissoes.totalPages > 0) && (
          <nav
            aria-label="Paginação de transmissões clínicas"
            className="mapping-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm sm:px-6"
          >
            <p className="text-slate-600">
              Página {paginacaoTransmissoes.number + 1} de{' '}
              {Math.max(paginacaoTransmissoes.totalPages, 1)} ({paginacaoTransmissoes.totalElements}{' '}
              {paginacaoTransmissoes.totalElements === 1 ? 'registro' : 'registros'})
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={carregando || paginacaoTransmissoes.number <= 0}
                onClick={() =>
                  setPaginaTransmissoes(Math.max(0, paginacaoTransmissoes.number - 1))
                }
                className="mapping-button"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={
                  carregando ||
                  paginacaoTransmissoes.number + 1 >= paginacaoTransmissoes.totalPages
                }
                onClick={() => setPaginaTransmissoes(paginacaoTransmissoes.number + 1)}
                className="mapping-button"
              >
                Próxima
              </button>
            </div>
          </nav>
        )}
    </section>
  );
}
