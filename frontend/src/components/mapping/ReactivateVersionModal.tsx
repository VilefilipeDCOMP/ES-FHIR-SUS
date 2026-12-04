import type React from 'react';
import { useEffect, useState, type FormEvent } from 'react';

interface Props {
  aberto: boolean;
  carregando: boolean;
  possuiAlteracoesNaoSalvas: boolean;
  onFechar: () => void;
  onConfirmar: (versao: number) => Promise<void>;
}

const MAX_VERSAO_INT32 = 2147483647;

function analisarNumeroVersao(valor: string): number | null {
  const limpo = valor.trim();
  if (!/^\d+$/.test(limpo)) return null;
  const numero = Number(limpo);
  if (!Number.isSafeInteger(numero) || numero < 1 || numero > MAX_VERSAO_INT32) {
    return null;
  }
  return numero;
}

export const ReactivateVersionModal: React.FC<Props> = ({
  aberto,
  carregando,
  possuiAlteracoesNaoSalvas,
  onFechar,
  onConfirmar,
}) => {
  const [versaoTexto, setVersaoTexto] = useState('');
  const [erroValidacao, setErroValidacao] = useState<string | null>(null);

  useEffect(() => {
    if (aberto) {
      setVersaoTexto('');
      setErroValidacao(null);
    }
  }, [aberto]);

  if (!aberto) return null;

  const fechar = () => {
    if (carregando) return;
    setVersaoTexto('');
    setErroValidacao(null);
    onFechar();
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (carregando) return;

    const versao = analisarNumeroVersao(versaoTexto);
    if (versao === null) {
      setErroValidacao('Informe um número de versão inteiro positivo (ex.: 1).');
      return;
    }

    setErroValidacao(null);
    await onConfirmar(versao);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reativar-versao-titulo"
        className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-xl"
      >
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="border-b px-5 py-4">
            <h2 id="reativar-versao-titulo" className="text-base font-semibold text-slate-900">
              Reativar versão histórica
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Informe o número da versão registrada no servidor para torná-la ativa novamente.
            </p>
          </div>

          <div className="space-y-3 p-5">
            {possuiAlteracoesNaoSalvas && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                Você possui alterações não salvas no rascunho. Ao confirmar, o rascunho atual será
                substituído pela versão reativada.
              </p>
            )}

            <div className="space-y-1">
              <label
                htmlFor="numero-versao-reativar"
                className="block text-sm font-semibold text-slate-900"
              >
                Número da versão
              </label>
              <input
                id="numero-versao-reativar"
                type="text"
                inputMode="numeric"
                value={versaoTexto}
                disabled={carregando}
                onChange={(e) => {
                  setVersaoTexto(e.target.value);
                  if (erroValidacao) setErroValidacao(null);
                }}
                placeholder="Ex.: 1"
                className="mapping-control w-full"
              />
            </div>

            {erroValidacao && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {erroValidacao}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">
            <button
              type="button"
              disabled={carregando}
              onClick={fechar}
              className="mapping-button"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={carregando}
              className="mapping-button mapping-button-primary"
            >
              {carregando ? 'Reativando...' : 'Confirmar reativação'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
