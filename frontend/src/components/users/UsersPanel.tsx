import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AcessoNegadoError,
  GestaoUsuariosApiError,
  NaoAutenticadoError,
  type AuthGateway,
} from '../../services/authApi';
import type {
  IdentidadeUsuario,
  PapelUsuario,
  ResumoUsuario,
} from '../../types/ui';

interface Props {
  gateway: AuthGateway;
  identidade: IdentidadeUsuario | null;
}

const LIMITE_LOGIN = 100;
const LIMITE_BYTES_SENHA = 72;

function possuiCaractereControle(texto: string): boolean {
  for (const ch of texto) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

function validarFormularioCadastro(login: string, senha: string): string | null {
  const loginNormalizado = login.trim();
  if (
    !loginNormalizado ||
    Array.from(loginNormalizado).length > LIMITE_LOGIN ||
    loginNormalizado.includes(':') ||
    possuiCaractereControle(loginNormalizado)
  ) {
    return 'Informe um login válido (sem ":" ou caracteres de controle, até 100 caracteres).';
  }

  if (!senha || !senha.trim()) {
    return 'Informe uma senha não vazia de até 72 bytes em UTF-8.';
  }

  if (new TextEncoder().encode(senha).length > LIMITE_BYTES_SENHA) {
    return 'Informe uma senha não vazia de até 72 bytes em UTF-8.';
  }

  return null;
}

function ordenarPorLogin(lista: ResumoUsuario[]): ResumoUsuario[] {
  return [...lista].sort((a, b) => a.login.localeCompare(b.login));
}

export function UsersPanel({ gateway, identidade }: Props) {
  const ehAdministrador = identidade?.papel === 'ADMINISTRADOR';

  const [usuarios, setUsuarios] = useState<ResumoUsuario[]>([]);
  const [carregandoLista, setCarregandoLista] = useState(false);
  const [acessoNegado, setAcessoNegado] = useState<string | null>(null);
  const [erroLista, setErroLista] = useState<string | null>(null);

  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [papel, setPapel] = useState<PapelUsuario>('EDITOR');
  const [cadastrando, setCadastrando] = useState(false);
  const [erroFormulario, setErroFormulario] = useState<string | null>(null);

  const [desativandoId, setDesativandoId] = useState<number | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);
  const versaoListaRef = useRef(0);

  useEffect(() => {
    return () => {
      setSenha('');
    };
  }, []);

  const carregar = useCallback(async () => {
    if (!gateway.modoAutenticacaoAtivo || !ehAdministrador) return;
    const geracao = ++versaoListaRef.current;
    setCarregandoLista(true);
    setAcessoNegado(null);
    setErroLista(null);
    try {
      const lista = await gateway.listarUsuarios();
      if (geracao !== versaoListaRef.current) return;
      setUsuarios(ordenarPorLogin(lista));
    } catch (err: unknown) {
      if (geracao !== versaoListaRef.current) return;
      if (err instanceof AcessoNegadoError) {
        setUsuarios([]);
        setAcessoNegado(err.message);
      } else if (err instanceof NaoAutenticadoError) {
        setUsuarios([]);
      } else if (err instanceof GestaoUsuariosApiError) {
        setErroLista(err.message);
      } else {
        setErroLista('Não foi possível consultar as contas cadastradas no servidor.');
      }
    } finally {
      if (geracao === versaoListaRef.current) {
        setCarregandoLista(false);
      }
    }
  }, [gateway, ehAdministrador]);

  useEffect(() => {
    void carregar();
    return () => {
      versaoListaRef.current += 1;
    };
  }, [carregar]);

  const handleCadastrar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErroFormulario(null);
    setErroAcao(null);
    setMensagemSucesso(null);

    const erroLocal = validarFormularioCadastro(login, senha);
    if (erroLocal) {
      setErroFormulario(erroLocal);
      return;
    }

    const loginNormalizado = login.trim();
    const senhaEnvio = senha;

    setCadastrando(true);
    try {
      const criada = await gateway.cadastrarUsuario({
        login: loginNormalizado,
        senha: senhaEnvio,
        papel,
      });
      versaoListaRef.current += 1;
      setCarregandoLista(false);
      setLogin('');
      setSenha('');
      setPapel('EDITOR');
      setUsuarios((atual) =>
        ordenarPorLogin([...atual.filter((item) => item.id !== criada.id), criada])
      );
      setMensagemSucesso(`Conta "${criada.login}" (${criada.papel}) cadastrada com sucesso.`);
    } catch (err: unknown) {
      if (err instanceof NaoAutenticadoError) {
        versaoListaRef.current += 1;
        setCarregandoLista(false);
        setSenha('');
        setUsuarios([]);
      } else if (err instanceof AcessoNegadoError || err instanceof GestaoUsuariosApiError) {
        setErroFormulario(err.message);
      } else {
        setErroFormulario('Não foi possível cadastrar a conta no servidor.');
      }
    } finally {
      setCadastrando(false);
    }
  };

  const handleDesativar = async (conta: ResumoUsuario) => {
    setErroAcao(null);
    setMensagemSucesso(null);
    setDesativandoId(conta.id);
    try {
      const atualizada = await gateway.desativarUsuario(conta.id);
      versaoListaRef.current += 1;
      setCarregandoLista(false);
      setUsuarios((atual) =>
        atual.map((item) => (item.id === atualizada.id ? atualizada : item))
      );
      setMensagemSucesso(`Conta "${atualizada.login}" desativada com sucesso.`);
    } catch (err: unknown) {
      if (err instanceof NaoAutenticadoError) {
        versaoListaRef.current += 1;
        setCarregandoLista(false);
        setSenha('');
        setUsuarios([]);
      } else if (err instanceof AcessoNegadoError || err instanceof GestaoUsuariosApiError) {
        setErroAcao(err.message);
      } else {
        setErroAcao('Não foi possível desativar a conta no servidor.');
      }
    } finally {
      setDesativandoId(null);
    }
  };

  if (!gateway.modoAutenticacaoAtivo) {
    return (
      <section className="mapping-surface space-y-2 p-5">
        <h1 className="text-lg font-bold text-slate-900">Gestão de Contas</h1>
        <p className="mapping-help">
          Modo de demonstração local ativo (<code>VITE_USE_MOCK_API=true</code>). Conecte ao
          servidor Spring Boot para gerenciar contas administrativas e de edição.
        </p>
      </section>
    );
  }

  if (!ehAdministrador) {
    return (
      <section className="space-y-4">
        <div
          role="alert"
          className="mapping-surface border-red-200 bg-red-50 p-5 text-red-900 space-y-1.5"
        >
          <h1 className="text-base font-bold text-red-900">
            Acesso restrito a administradores (HTTP 403)
          </h1>
          <p className="text-sm leading-relaxed">
            Seu perfil não possui permissão para listar, cadastrar ou desativar contas de acesso.
          </p>
          {identidade && (
            <p className="text-xs text-red-800">
              Usuário autenticado: <code>{identidade.usuario}</code> ({identidade.papel}). A gestão
              de contas é restrita ao papel <code>ADMINISTRADOR</code>.
            </p>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <header className="mapping-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div>
          <h1 className="text-lg font-bold text-slate-900 sm:text-[22px]">
            Gestão de Contas
          </h1>
          <p className="mapping-help">
            Cadastro e desativação de contas de acesso administrativo e editorial (
            <code>GET /api/usuarios</code>, <code>POST /api/usuarios</code>,{' '}
            <code>PATCH /api/usuarios/{'{id}'}/desativar</code>).
          </p>
        </div>
        <button
          type="button"
          disabled={carregandoLista}
          onClick={() => void carregar()}
          className="mapping-button"
        >
          {carregandoLista ? 'Atualizando...' : 'Atualizar'}
        </button>
      </header>

      {mensagemSucesso && (
        <div
          role="status"
          className="mapping-surface border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          {mensagemSucesso}
        </div>
      )}

      {acessoNegado && (
        <div
          role="alert"
          className="mapping-surface border-red-200 bg-red-50 p-5 text-red-900 space-y-1.5"
        >
          <h2 className="text-base font-bold text-red-900">
            Acesso negado pelo servidor (HTTP 403)
          </h2>
          <p className="text-sm leading-relaxed">{acessoNegado}</p>
        </div>
      )}

      {!acessoNegado && (
        <>
          <form onSubmit={handleCadastrar} className="mapping-surface space-y-4 p-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Cadastrar nova conta</h2>
              <p className="mapping-help">
                As credenciais são enviadas para validação no servidor com hash BCrypt e não são
                armazenadas após o cadastro.
              </p>
            </div>

            {erroFormulario && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {erroFormulario}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="conta-login" className="block text-sm font-semibold text-slate-800">
                  Login
                </label>
                <input
                  id="conta-login"
                  type="text"
                  autoComplete="off"
                  value={login}
                  disabled={cadastrando}
                  onChange={(e) => {
                    if (erroFormulario) setErroFormulario(null);
                    setLogin(e.target.value);
                  }}
                  placeholder="ex.: editor.lab"
                  className="mapping-control w-full"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="conta-senha" className="block text-sm font-semibold text-slate-800">
                  Senha
                </label>
                <input
                  id="conta-senha"
                  type="password"
                  autoComplete="new-password"
                  value={senha}
                  disabled={cadastrando}
                  onChange={(e) => {
                    if (erroFormulario) setErroFormulario(null);
                    setSenha(e.target.value);
                  }}
                  className="mapping-control w-full"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="conta-papel" className="block text-sm font-semibold text-slate-800">
                  Papel
                </label>
                <select
                  id="conta-papel"
                  value={papel}
                  disabled={cadastrando}
                  onChange={(e) => setPapel(e.target.value as PapelUsuario)}
                  className="mapping-control w-full"
                >
                  <option value="EDITOR">EDITOR</option>
                  <option value="ADMINISTRADOR">ADMINISTRADOR</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={cadastrando}
                className="mapping-button mapping-button-primary"
              >
                {cadastrando ? 'Cadastrando...' : 'Cadastrar conta'}
              </button>
            </div>
          </form>

          {erroLista && (
            <div
              role="alert"
              className="mapping-surface border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {erroLista}
            </div>
          )}

          {erroAcao && (
            <div
              role="alert"
              className="mapping-surface border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {erroAcao}
            </div>
          )}

          <div className="mapping-surface overflow-x-auto">
            {carregandoLista && usuarios.length === 0 ? (
              <p className="p-5 text-sm text-slate-600">Carregando contas cadastradas...</p>
            ) : usuarios.length === 0 ? (
              <p className="p-5 text-sm text-slate-600">
                Nenhuma conta cadastrada encontrada no servidor.
              </p>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-3">Login</th>
                    <th className="px-4 py-3">Papel</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {usuarios.map((conta) => {
                    const contaAtual = conta.login === identidade.usuario;
                    const emDesativacao = desativandoId === conta.id;
                    return (
                      <tr key={conta.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <code>{conta.login}</code>
                            {contaAtual && (
                              <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">
                                conta atual
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-800">
                            {conta.papel}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                              conta.ativo
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-slate-200 bg-slate-100 text-slate-600'
                            }`}
                          >
                            {conta.ativo ? 'Ativa' : 'Inativa'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {!conta.ativo ? (
                            <span className="text-xs font-medium text-slate-500">Desativada</span>
                          ) : contaAtual ? (
                            <span className="text-xs font-medium text-slate-500">
                              Não é possível desativar a própria conta
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={emDesativacao}
                              aria-label={`Desativar conta ${conta.login}`}
                              onClick={() => void handleDesativar(conta)}
                              className="mapping-button min-h-8 border-red-200 px-3 py-1 text-xs text-red-700 hover:bg-red-50"
                            >
                              {emDesativacao ? 'Desativando...' : 'Desativar'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </section>
  );
}
