import { useState, type FormEvent } from 'react';
import type { DominioValores, MapeamentoConfig } from '../../types/domain';
import type { ResultadoAcaoLocal } from '../../types/ui';
import { listarReferenciasDominio } from '../../utils/mappingValidation';

type Linha = { id: string; origem: string; destino: string };

type Props = {
  config: MapeamentoConfig;
  onSalvar: (tabela: DominioValores, nomeAnterior?: string) => ResultadoAcaoLocal;
  onExcluir: (nome: string) => ResultadoAcaoLocal;
};

export function DomainsTab({ config, onSalvar, onExcluir }: Props) {
  const [selecao, setSelecao] = useState<{ nome?: string } | null>(null);
  const [busca, setBusca] = useState('');
  const [nomeConsulta, setNomeConsulta] = useState<string>();
  const [mensagem, setMensagem] = useState('');
  const selecionado = config.dominios.find((dominio) => dominio.nome === selecao?.nome);
  const termo = busca.trim().toLowerCase();
  const filtrados = config.dominios.filter((dominio) => dominio.nome.toLowerCase().includes(termo));
  const emConsulta = filtrados.find((dominio) => dominio.nome === nomeConsulta) ?? filtrados[0];

  return (
    <section aria-labelledby="titulo-dominios" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 id="titulo-dominios" className="text-lg font-semibold text-slate-900">Domínios de valores</h2>
          <p className="mt-1 text-sm text-slate-600">Gerencie as tabelas de equivalência usadas nas regras do rascunho.</p>
        </div>
        <button type="button" onClick={() => { setMensagem(''); setBusca(''); setSelecao({}); }}
          className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          Novo domínio
        </button>
      </div>
      {mensagem && <p role="status" className="border-b border-emerald-100 bg-emerald-50 px-5 py-2 text-sm text-emerald-800">{mensagem}</p>}
      <div className="grid lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        <div className="min-w-0 border-b border-slate-200 bg-slate-50/70 p-4 lg:border-r lg:border-b-0">
          <label className="block text-xs font-semibold text-slate-700">
            Buscar domínio
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Nome da tabela" className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" />
          </label>
          <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto" aria-label="Domínios do rascunho">
            {filtrados.map((dominio) => {
              const quantidade = Object.keys(dominio.equivalencia).length;
              return (
                <li key={dominio.nome}>
                  <button type="button" aria-pressed={(selecao ? selecionado : emConsulta)?.nome === dominio.nome}
                    onClick={() => {
                      setMensagem('');
                      setNomeConsulta(dominio.nome);
                      setSelecao({ nome: dominio.nome });
                    }}
                    className="w-full rounded-lg border border-transparent px-3 py-2.5 text-left hover:bg-white aria-pressed:border-blue-200 aria-pressed:bg-blue-50 aria-pressed:text-blue-900">
                    <span className="block break-words font-mono text-xs font-semibold">{dominio.nome}</span>
                    <span className="mt-1 block text-xs text-slate-600">{quantidade} {quantidade === 1 ? 'par' : 'pares'}</span>
                  </button>
                </li>
              );
            })}
            {filtrados.length === 0 && <li className="px-2 py-3 text-sm text-slate-600">{termo ? 'Nenhum domínio encontrado.' : 'Nenhum domínio no rascunho.'}</li>}
          </ul>
        </div>
        <div className="min-w-0">
        {(selecionado || (selecao && !selecao.nome)) ? (
          <DomainForm key={selecionado ? `dominio:${selecionado.nome}` : 'novo'}
            dominio={selecionado}
            config={config}
            onSalvar={(tabela, anterior) => {
              const res = onSalvar(tabela, anterior);
              if (res.ok) {
                setNomeConsulta(tabela.nome);
                setBusca('');
                setMensagem(`Domínio "${tabela.nome}" aplicado ao rascunho.`);
                setSelecao(null);
              }
              return res;
            }}
            onExcluir={(nome) => {
              const res = onExcluir(nome);
              if (res.ok) {
                setMensagem(`Domínio "${nome}" removido do rascunho.`);
                setSelecao(null);
              }
              return res;
            }}
            onCancelar={() => setSelecao(null)} />
        ) : emConsulta ? (
          <div className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="break-all font-mono text-sm font-semibold text-slate-900">{emConsulta.nome}</h3>
              <button type="button" onClick={() => setSelecao({ nome: emConsulta.nome })}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                Editar domínio
              </button>
            </div>
            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full table-fixed text-left text-sm">
                <thead className="sticky top-0 bg-slate-100 text-xs text-slate-700">
                  <tr>
                    <th scope="col" className="px-3 py-2">Código de origem</th>
                    <th scope="col" className="px-3 py-2">Código de destino</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-xs">
                  {Object.entries(emConsulta.equivalencia).map(([origem, destino]) =>
                    <tr key={origem}>
                      <td className="break-words px-3 py-2">{origem}</td>
                      <td className="break-words px-3 py-2">{destino}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <p className="p-5 text-sm text-slate-600">{termo ? 'Tente outro nome para consultar uma tabela.' : 'Crie um domínio para começar a cadastrar equivalências.'}</p>
        )}
        </div>
      </div>
    </section>
  );
}

function linha(origem = '', destino = ''): Linha {
  return { id: crypto.randomUUID(), origem, destino };
}

function DomainForm({ dominio, config, onSalvar, onExcluir, onCancelar }: Props & {
  dominio?: DominioValores;
  onCancelar: () => void;
}) {
  const [nome, setNome] = useState(dominio?.nome ?? '');
  const [linhas, setLinhas] = useState(() => {
    const pares = Object.entries(dominio?.equivalencia ?? {});
    return pares.length ? pares.map(([origem, destino]) => linha(origem, destino)) : [linha()];
  });
  const [erro, setErro] = useState('');
  const referencias = dominio ? listarReferenciasDominio(config, dominio.nome) : [];

  function aplicar(e: FormEvent) {
    e.preventDefault();
    const pares = linhas.map(({ origem, destino }) => [origem.trim(), destino.trim()] as const)
      .filter(([origem, destino]) => origem || destino);
    if (!nome.trim() || pares.length === 0 || pares.some(([origem, destino]) => !origem || !destino)) {
      setErro('Informe o nome e preencha os dois códigos de cada equivalência.');
      return;
    }
    if (new Set(pares.map(([origem]) => origem)).size !== pares.length) {
      setErro('Cada código de origem só pode aparecer uma vez na tabela.');
      return;
    }
    const res = onSalvar({ nome: nome.trim(), equivalencia: Object.fromEntries(pares) }, dominio?.nome);
    if (!res.ok) setErro(res.erro);
  }

  return (
    <form onSubmit={aplicar} className="space-y-4 p-5 text-sm">
      <h3 className="font-semibold text-slate-900">{dominio ? 'Editar domínio' : 'Criar domínio'}</h3>
      <label className="block text-xs font-semibold text-slate-700">
        Nome do domínio
        <input value={nome} onChange={(e) => setNome(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono font-normal" />
      </label>
      <fieldset className="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <legend className="px-1 text-xs font-semibold text-slate-700">Equivalências</legend>
        <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] gap-2 text-xs text-slate-600">
          <span>Código de origem</span><span>Código de destino</span>
        </div>
        <div className="max-h-72 space-y-2 overflow-y-auto">
        {linhas.map((par, i) => (
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-2" key={par.id}>
            {(['origem', 'destino'] as const).map((campo) => (
              <input key={campo} aria-label={`Código de ${campo} ${i + 1}`} value={par[campo]}
                onChange={(e) => setLinhas((prev) =>
                  prev.map((item) => item.id === par.id ? { ...item, [campo]: e.target.value } : item))}
                className="min-w-0 rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs" />
            ))}
            <button type="button" aria-label={`Remover equivalência ${i + 1}`}
              onClick={() => setLinhas((prev) => prev.filter((item) => item.id !== par.id))}
              className="rounded-md py-1 text-red-700 hover:bg-red-50">×</button>
          </div>
        ))}
        </div>
        <button type="button" onClick={() => setLinhas((prev) => [...prev, linha()])}
          className="rounded-md border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50">+ Equivalência</button>
      </fieldset>
      {referencias.length > 0 && (
        <details className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700">
          <summary className="cursor-pointer font-semibold">Regras que usam este domínio ({referencias.length})</summary>
          <ul className="mt-1 space-y-1">
            {referencias.map((ref) => <li key={ref.local}><code>{ref.recurso}.{ref.lista} → {ref.caminhoDestino}</code></li>)}
          </ul>
        </details>
      )}
      {erro && <p role="alert" className="rounded bg-red-50 p-2 text-red-700">{erro}</p>}
      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3 text-xs">
        <button type="submit" className="rounded bg-blue-600 px-3 py-2 font-semibold text-white">Aplicar domínio</button>
        <button type="button" onClick={onCancelar} className="rounded border bg-white px-3 py-2">Cancelar</button>
        {dominio && <button type="button" onClick={() => {
          const res = onExcluir(dominio.nome);
          if (!res.ok) setErro(res.erro);
        }} className="rounded px-3 py-2 text-red-700 hover:bg-red-50">Excluir domínio</button>}
      </div>
    </form>
  );
}
