import { useCallback, useEffect, useState } from 'react';
import {
  AcessoNegadoError,
  NaoAutenticadoError,
  type AuthGateway,
} from '../../services/authApi';
import type { IdentidadeUsuario, RegistroAuditoriaConfig } from '../../types/ui';

interface Props {
  gateway: AuthGateway;
  identidade: IdentidadeUsuario | null;
}

export function AuditPanel({ gateway, identidade }: Props) {
  const [registros, setRegistros] = useState<RegistroAuditoriaConfig[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [acessoNegado, setAcessoNegado] = useState<string | null>(null);
  const [erroGeral, setErroGeral] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!gateway.modoAutenticacaoAtivo) return;
    setCarregando(true);
    setAcessoNegado(null);
    setErroGeral(null);
    try {
      const lista = await gateway.consultarAuditoria();
      setRegistros(lista);
    } catch (err: unknown) {
      if (err instanceof AcessoNegadoError) {
        setRegistros([]);
        setAcessoNegado(err.message);
      } else if (err instanceof NaoAutenticadoError) {
        setRegistros([]);
      } else {
        setErroGeral('Não foi possível consultar os registros de auditoria no servidor.');
      }
    } finally {
      setCarregando(false);
    }
  }, [gateway]);

  useEffect(() => {
    void carregar();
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

  return (
    <section className="space-y-4">
      <header className="mapping-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div>
          <h1 className="text-lg font-bold text-slate-900 sm:text-[22px]">
            Auditoria de Configuração
          </h1>
          <p className="mapping-help">
            Histórico de ativações de versões de mapeamento registrado pelo servidor (
            <code>GET /api/auditoria</code>).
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
          {carregando && registros.length === 0 ? (
            <p className="p-5 text-sm text-slate-600">Carregando registros de auditoria...</p>
          ) : registros.length === 0 ? (
            <p className="p-5 text-sm text-slate-600">
              Nenhum registro de auditoria encontrado no servidor.
            </p>
          ) : (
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
                {registros.map((item, idx) => (
                  <tr key={`${item.datahora}-${item.versaoAtual}-${idx}`} className="hover:bg-slate-50">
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
          )}
        </div>
      )}
    </section>
  );
}
