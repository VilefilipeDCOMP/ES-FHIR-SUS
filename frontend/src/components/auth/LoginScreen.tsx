import { useState, type FormEvent } from 'react';

interface Props {
  erro: string | null;
  carregando: boolean;
  onEntrar: (usuario: string, senha: string) => Promise<boolean>;
  onLimparErro: () => void;
}

export function LoginScreen({ erro, carregando, onEntrar, onLimparErro }: Props) {
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await onEntrar(usuario, senha);
  };

  return (
    <div className="min-h-screen flex flex-col justify-center bg-[#F8FAFC] px-4 py-8 text-slate-900">
      <div className="mx-auto w-full max-w-md space-y-4">
        <div className="text-center space-y-1">
          <span className="inline-block rounded-md bg-slate-900 px-3 py-1 text-sm font-bold tracking-tight text-white">
            FHIR SUS+
          </span>
          <h1 className="text-xl font-bold text-slate-900">Acesso à plataforma</h1>
          <p className="text-xs text-slate-600">
            Ambiente local com dados sintéticos · Autenticação HTTP Basic
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mapping-surface space-y-4 p-6">
          {erro && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
            >
              {erro}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="auth-usuario" className="block text-sm font-semibold text-slate-800">
              Usuário
            </label>
            <input
              id="auth-usuario"
              type="text"
              autoComplete="username"
              value={usuario}
              disabled={carregando}
              onChange={(e) => {
                if (erro) onLimparErro();
                setUsuario(e.target.value);
              }}
              placeholder="ex.: administrador ou editor"
              className="mapping-control w-full"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="auth-senha" className="block text-sm font-semibold text-slate-800">
              Senha
            </label>
            <input
              id="auth-senha"
              type="password"
              autoComplete="current-password"
              value={senha}
              disabled={carregando}
              onChange={(e) => {
                if (erro) onLimparErro();
                setSenha(e.target.value);
              }}
              className="mapping-control w-full"
            />
          </div>

          <button
            type="submit"
            disabled={carregando}
            className="mapping-button mapping-button-primary w-full"
          >
            {carregando ? 'Verificando...' : 'Entrar'}
          </button>
        </form>
      </div>
    </div>
  );
}
