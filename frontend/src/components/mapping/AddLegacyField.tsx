import { useState, type FormEvent } from 'react';
import type { CampoLegado, ResultadoAcaoLocal, TipoDadoCampo } from '../../types/ui';

const tipos: [TipoDadoCampo, string][] = [
  ['string', 'Texto'],
  ['number', 'Número'],
  ['boolean', 'Booleano'],
  ['object', 'Objeto'],
  ['array', 'Lista'],
  ['null', 'Nulo'],
];

export function AddLegacyField({
  onAdicionar,
}: {
  onAdicionar: (campo: CampoLegado) => ResultadoAcaoLocal;
}) {
  const [aberto, setAberto] = useState(false);
  const [caminho, setCaminho] = useState('');
  const [tipo, setTipo] = useState<TipoDadoCampo>('string');
  const [erro, setErro] = useState('');

  function fechar() {
    setAberto(false);
    setCaminho('');
    setTipo('string');
    setErro('');
  }

  function adicionar(e: FormEvent) {
    e.preventDefault();
    const resultado = onAdicionar({ caminho, tipo, valorExemplo: '' });
    if (resultado.ok) fechar();
    else setErro(resultado.erro);
  }

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)}
        className="rounded border border-blue-200 bg-white px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50">
        + Campo legado
      </button>
    );
  }

  return (
    <form onSubmit={adicionar} className="space-y-2 rounded border border-blue-200 bg-white p-2 text-xs">
      <label className="block font-medium">
        Caminho do campo legado
        <input value={caminho} onChange={(e) => setCaminho(e.target.value)} placeholder="paciente.nome"
          autoFocus className="mt-1 w-full rounded border px-2 py-1.5 font-mono" />
      </label>
      <label className="block font-medium">
        Tipo do campo
        <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoDadoCampo)}
          className="ml-2 rounded border px-2 py-1.5">
          {tipos.map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
        </select>
      </label>
      {erro && <p role="alert" className="text-red-700">{erro}</p>}
      <div className="flex gap-2">
        <button type="submit" className="rounded bg-blue-600 px-2 py-1.5 font-medium text-white">Adicionar campo</button>
        <button type="button" onClick={fechar} className="rounded border px-2 py-1.5">Cancelar</button>
      </div>
    </form>
  );
}
