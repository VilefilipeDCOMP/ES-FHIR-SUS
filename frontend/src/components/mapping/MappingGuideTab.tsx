import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  MAPEAMENTO_OBSERVATION_GUIA,
  OBSERVATION_FHIR_GUIA,
  OBSERVATION_LEGADO_GUIA,
} from '../../data/mappingGuideObservation';
import {
  CAMINHOS_GUIA,
  CORRECOES_CAMINHOS_GUIA,
  ERROS_COMUNS_GUIA,
  EXEMPLO_CONFIG_CONDICAO_GUIA,
  EXEMPLO_CONFIG_EXPRESSAO_GUIA,
  EXEMPLO_CONFIG_TRANSFORMACAO_GUIA,
  EXEMPLOS_DATA_GUIA,
  EXEMPLOS_JSONATA_GUIA,
  FORMATOS_DATA_GUIA,
  FORMULA_DECIMAL_REVERSA_GUIA,
  PEDIDO_GUIA,
  RECURSOS_GUIA,
  TIPOS_CONVERSAO_GUIA,
  VARIAVEIS_JSONATA_GUIA,
} from '../../data/mappingGuideReference';
import { RECURSOS_OFICIAIS_FHIR } from '../../types/domain';
import { ROTULOS_CONVERSAO } from './conversionLabels';

const SECOES = [
  ['guia-passos', 'Visão geral e passo a passo'],
  ['guia-caminhos', 'Caminhos e obrigatoriedade'],
  ['guia-regras', 'Regras básicas'],
  ['guia-avancado', 'Regras avançadas'],
  ['guia-exemplo', 'Exemplo de Observation'],
] as const;

type SecaoId = (typeof SECOES)[number][0];
type CardAvancadoId = 'TRANSFORMACAO' | 'EXPRESSAO' | 'CONDICAO';

const CARDS_AVANCADOS_IDS: readonly CardAvancadoId[] = ['TRANSFORMACAO', 'EXPRESSAO', 'CONDICAO'];
const TEMPO_FEEDBACK_COPIA_MS = 2500;

function BadgeCodigo({ children }: { children: ReactNode }) {
  return (
    <code className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-800">
      {children}
    </code>
  );
}

function AvisoGuia({
  tipo,
  titulo,
  children,
}: {
  tipo: 'dica' | 'atencao';
  titulo: string;
  children: ReactNode;
}) {
  const estilos =
    tipo === 'atencao'
      ? 'border-amber-200 bg-amber-50/70 text-amber-950'
      : 'border-blue-200 bg-blue-50/60 text-slate-800';
  const corTitulo = tipo === 'atencao' ? 'text-amber-900' : 'text-blue-900';

  return (
    <div className={`rounded-lg border px-4 py-3 text-sm leading-6 ${estilos}`}>
      <p className={`text-xs font-bold tracking-wide uppercase ${corTitulo}`}>{titulo}</p>
      <div className="mt-1 space-y-1.5">{children}</div>
    </div>
  );
}

function ResumoRegra({
  oQueFaz,
  quandoUsar,
  comoConfigurar,
}: {
  oQueFaz: ReactNode;
  quandoUsar: ReactNode;
  comoConfigurar: ReactNode;
}) {
  return (
    <dl className="grid gap-2.5 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3.5 text-sm leading-5 sm:grid-cols-3 sm:gap-4">
      <div className="space-y-1">
        <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">O que faz</dt>
        <dd className="text-slate-700">{oQueFaz}</dd>
      </div>
      <div className="space-y-1">
        <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Quando usar</dt>
        <dd className="text-slate-700">{quandoUsar}</dd>
      </div>
      <div className="space-y-1">
        <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Como configurar</dt>
        <dd className="text-slate-700">{comoConfigurar}</dd>
      </div>
    </dl>
  );
}

function Trecho({ titulo, texto }: { titulo: string; texto: string }) {
  const [aviso, setAviso] = useState('');
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
    },
    []
  );

  async function copiar() {
    if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
    try {
      await navigator.clipboard.writeText(texto);
      setAviso('Copiado!');
    } catch {
      setAviso('Selecione o texto para copiar.');
    }
    timeoutRef.current = setTimeout(() => {
      setAviso('');
      timeoutRef.current = null;
    }, TEMPO_FEEDBACK_COPIA_MS);
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
      <div className="flex items-start justify-between gap-3 bg-slate-100/70 px-4 py-2.5">
        <p className="text-xs font-semibold text-slate-800 sm:text-sm">{titulo}</p>
        <div className="shrink-0 text-right">
          <button
            type="button"
            onClick={copiar}
            aria-label={`Copiar ${titulo.toLowerCase()}`}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50"
          >
            Copiar
          </button>
          <span role="status" className={aviso ? 'mt-0.5 block max-w-28 text-xs font-medium text-emerald-700' : 'sr-only'}>
            {aviso}
          </span>
        </div>
      </div>
      <pre
        aria-label={titulo}
        tabIndex={0}
        className="max-h-80 overflow-auto whitespace-pre-wrap break-words border-t border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-6 text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <code>{texto}</code>
      </pre>
    </div>
  );
}

function Tabela({ cabecalhos, linhas }: { cabecalhos: string[]; linhas: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full border-collapse text-left text-sm leading-5">
        <thead className="bg-slate-100/90 text-xs font-semibold tracking-wide text-slate-700 uppercase">
          <tr>
            {cabecalhos.map((titulo) => (
              <th key={titulo} scope="col" className="px-3.5 py-2.5">
                {titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {linhas.map((linha, indice) => (
            <tr key={indice} className="hover:bg-slate-50/60">
              {linha.map((celula, coluna) => (
                <td key={coluna} className="px-3.5 py-2.5 align-top text-slate-700">
                  {celula}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Fluxo({
  entrada,
  regra,
  saida,
}: {
  entrada: ReactNode;
  regra: ReactNode;
  saida: ReactNode;
}) {
  return (
    <dl className="grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-[1fr_1.6fr_1fr]">
      {(
        [
          ['Entrada', entrada],
          ['Configuração / Regra', regra],
          ['Saída esperada', saida],
        ] as const
      ).map(([rotulo, valor]) => (
        <div key={rotulo} className="min-w-0 bg-white px-3.5 py-2.5">
          <dt className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{rotulo}</dt>
          <dd className="mt-1 text-sm leading-5 text-slate-800">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

function Secao({
  indice,
  onFocarSecao,
  children,
}: {
  indice: 0 | 1 | 2 | 3 | 4;
  onFocarSecao: (id: SecaoId) => void;
  children: ReactNode;
}) {
  const [id, titulo] = SECOES[indice];
  return (
    <section
      data-guia-secao={id}
      aria-labelledby={id}
      onFocusCapture={() => onFocarSecao(id)}
      className="space-y-5 border-t border-slate-200 pt-8 first:border-0 first:pt-0"
    >
      <h3 id={id} tabIndex={-1} className="scroll-mt-5 text-xl font-semibold text-slate-900">
        {titulo}
      </h3>
      {children}
    </section>
  );
}

function CardAvancado({
  titulo,
  identificador,
  subtitulo,
  aberto,
  onAlternar,
  children,
}: {
  titulo: string;
  identificador: string;
  subtitulo: string;
  aberto: boolean;
  onAlternar: () => void;
  children: ReactNode;
}) {
  const painelId = useId();
  const botaoId = useId();

  return (
    <div
      className={`overflow-hidden rounded-xl border transition-colors ${
        aberto
          ? 'border-blue-200 bg-white shadow-[0_2px_8px_rgba(15,23,42,0.05)]'
          : 'border-slate-200 bg-white hover:border-slate-300'
      }`}
    >
      <h4 className="m-0">
        <button
          id={botaoId}
          type="button"
          aria-expanded={aberto}
          aria-controls={painelId}
          onClick={onAlternar}
          className={`group flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors sm:px-5 sm:py-4 ${
            aberto ? 'border-b border-slate-200 bg-blue-50/40' : 'hover:bg-slate-50/80'
          }`}
        >
          <span className="min-w-0 flex-1 space-y-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-base font-semibold text-slate-900">{titulo}</span>
              <BadgeCodigo>{identificador}</BadgeCodigo>
            </span>
            <span className="block text-xs leading-5 font-normal text-slate-600 sm:text-[13px]">
              {subtitulo}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2 text-xs font-semibold text-slate-600 group-hover:text-blue-700">
            <span className="hidden sm:inline">{aberto ? 'Recolher' : 'Expandir'}</span>
            <span
              className={`grid size-7 place-items-center rounded-full border transition-colors ${
                aberto
                  ? 'border-blue-200 bg-white text-blue-700'
                  : 'border-slate-200 bg-slate-50 text-slate-600 group-hover:border-blue-200 group-hover:bg-blue-50 group-hover:text-blue-700'
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                className={`size-4 motion-safe:transition-transform motion-safe:duration-200 ${
                  aberto ? 'rotate-180' : ''
                }`}
              >
                <path
                  d="M5.5 7.75L10 12.25L14.5 7.75"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </span>
        </button>
      </h4>
      <div
        id={painelId}
        role="region"
        aria-labelledby={botaoId}
        hidden={!aberto}
        className="space-y-5 p-4 sm:p-5"
      >
        {children}
      </div>
    </div>
  );
}

function RegrasBasicas({ onFocarSecao }: { onFocarSecao: (id: SecaoId) => void }) {
  return (
    <Secao indice={2} onFocarSecao={onFocarSecao}>
      <div className="space-y-2">
        <h4 className="text-base font-semibold text-slate-900">Tipos de conversão disponíveis</h4>
        <p>
          O sistema oferece cinco tipos de regra para transformar cada campo entre o formato legado do laboratório e o padrão FHIR R4:
        </p>
      </div>

      <Tabela
        cabecalhos={['Tipo de conversão', 'Nome no JSON', 'Quando usar']}
        linhas={TIPOS_CONVERSAO_GUIA.map(({ tipo, quandoUsar }) => [
          <span className="font-medium text-slate-900">{ROTULOS_CONVERSAO[tipo]}</span>,
          <BadgeCodigo>{tipo}</BadgeCodigo>,
          quandoUsar,
        ])}
      />

      <div className="space-y-4">
        <article className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-base font-semibold text-slate-900">{ROTULOS_CONVERSAO.DIRETA}</h4>
            <BadgeCodigo>DIRETA</BadgeCodigo>
          </div>
          <ResumoRegra
            oQueFaz={
              <>
                Copia o valor de origem para o destino mantendo o tipo original (<code>92.4</code>, <code>"001"</code>, <code>false</code>, lista ou objeto).
              </>
            }
            quandoUsar="Quando o dado já está pronto no formato esperado pelo sistema de destino."
            comoConfigurar={
              <>
                Selecione a origem e o destino em <strong>Mapeamento de campos</strong> (ou defina <code>parametroConversao: null</code> no JSON).
              </>
            }
          />
          <Fluxo
            entrada={<code>"mg/dL"</code>}
            regra={
              <>
                <code>$.unidade</code> → <code>valueQuantity.unit</code>
              </>
            }
            saida={<code>"mg/dL"</code>}
          />
        </article>

        <article className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-base font-semibold text-slate-900">{ROTULOS_CONVERSAO.CONSTANTE}</h4>
            <BadgeCodigo>CONSTANTE</BadgeCodigo>
          </div>
          <ResumoRegra
            oQueFaz="Grava sempre o mesmo valor textual fixo no campo de destino, sem ler nenhum campo da entrada."
            quandoUsar={
              <>
                Para identificadores fixos de estrutura ou terminologia, como <code>resourceType</code> ou <code>code.coding[0].system</code>.
              </>
            }
            comoConfigurar={
              <>
                Clique em <strong>+ Constante</strong> no campo de destino e informe o texto em <code>parametroConversao</code> (sem <code>caminhoOrigem</code>).
              </>
            }
          />
          <Fluxo
            entrada="Independe do JSON de entrada"
            regra={
              <>
                Gravar texto fixo em <code>resourceType</code>
              </>
            }
            saida={<code>"Observation"</code>}
          />
        </article>

        <article className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-base font-semibold text-slate-900">{ROTULOS_CONVERSAO.DOMINIO}</h4>
            <BadgeCodigo>DOMINIO</BadgeCodigo>
          </div>
          <ResumoRegra
            oQueFaz="Traduz um código textual de entrada pelo código equivalente cadastrado em uma tabela de domínio."
            quandoUsar={
              <>
                Para converter tabelas locais em códigos padronizados (ex.: exame local para LOINC ou situação do laudo para <code>status</code> FHIR).
              </>
            }
            comoConfigurar={
              <>
                Em <strong>Domínios</strong>, clique em <strong>Novo domínio</strong>, adicione os pares em <strong>+ Equivalência</strong>, salve em <strong>Aplicar domínio</strong> e selecione a tabela na regra.
              </>
            }
          />
          <Fluxo
            entrada={<code>"LAB-042"</code>}
            regra={
              <>
                Consultar tabela <code>codigos_exames</code>
              </>
            }
            saida={<code>"2345-7"</code>}
          />
          <AvisoGuia tipo="dica" titulo="Dica · Correspondência exata e uso nos dois sentidos">
            <p>
              A consulta diferencia maiúsculas e minúsculas; códigos fora da tabela geram <code>CODIGO_SEM_EQUIVALENCIA</code>. Ao preencher um código FHIR, defina também o campo <code>system</code> correspondente.
            </p>
            <p>
              A mesma tabela pode ser reutilizada na ida e na volta quando cada código de destino aparece uma única vez. Se dois códigos de origem apontarem para o mesmo destino, a tradução reversa é rejeitada com <code>CONFIGURACAO_INVALIDA</code>.
            </p>
          </AvisoGuia>
        </article>
      </div>
    </Secao>
  );
}

function RegrasAvancadas({ onFocarSecao }: { onFocarSecao: (id: SecaoId) => void }) {
  const [abertos, setAbertos] = useState<Record<CardAvancadoId, boolean>>({
    TRANSFORMACAO: true,
    EXPRESSAO: false,
    CONDICAO: false,
  });

  const todosAbertos = CARDS_AVANCADOS_IDS.every((id) => abertos[id]);

  function alternarCard(id: CardAvancadoId) {
    setAbertos((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function alternarTodos() {
    const novoEstado = !todosAbertos;
    setAbertos({
      TRANSFORMACAO: novoEstado,
      EXPRESSAO: novoEstado,
      CONDICAO: novoEstado,
    });
  }

  return (
    <Secao indice={3} onFocarSecao={onFocarSecao}>
      <p>
        Quando a cópia simples ou uma tabela de domínio não bastam, use transformações nativas, fórmulas JSONata ou obrigatoriedade condicional. Todas essas regras são validadas e executadas diretamente pelo motor de conversão.
      </p>

      <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/50 p-4">
        <h4 className="text-sm font-semibold text-slate-900">Como configurar e testar regras avançadas</h4>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-6 text-slate-700">
          <li>
            Em <strong>Mapeamento de campos</strong>, crie ou clique em <strong>Editar</strong> na regra para abrir o painel lateral <strong>Regras de transformação</strong>.
          </li>
          <li>
            Escolha <strong>Converter ou formatar valor</strong> (<code>TRANSFORMACAO</code>) ou <strong>Aplicar fórmula JSONata</strong> (<code>EXPRESSAO</code>), ou preencha o campo opcional <strong>Condição de obrigatoriedade</strong> (<code>condicaoObrigatoriedade</code>), e clique em <strong>Aplicar regra</strong>.
          </li>
          <li>
            Se preferir editar em arquivo, use <strong>Baixar JSON</strong> e <strong>Importar para rascunho</strong> na aba <strong>Prévia do mapeamento</strong> (ou copie um dos modelos completos abaixo).
          </li>
          <li>
            Carregue um payload em <strong>Carregar JSON</strong> e clique em <strong>Validar</strong> e <strong>Testar</strong>. Conectado ao servidor, o selo <strong>Motor real</strong> executa todas as regras avançadas; offline, a <strong>Prévia local</strong> simula apenas regras básicas sem condição.
          </li>
        </ol>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Catálogo de recursos avançados
          </p>
          <button
            type="button"
            onClick={alternarTodos}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50"
          >
            {todosAbertos ? 'Recolher todos' : 'Expandir todos'}
          </button>
        </div>

        <CardAvancado
          titulo="Transformações nativas"
          identificador="TRANSFORMACAO"
          subtitulo="Limpa pontuação de identificadores, converte decimais textuais e formata datas, horas e fusos horários."
          aberto={abertos.TRANSFORMACAO}
          onAlternar={() => alternarCard('TRANSFORMACAO')}
        >
          <p>
            Aplica uma função nativa pronta ao valor lido em <code>caminhoOrigem</code>. Informe o nome da função em <code>parametroConversao</code>:
          </p>

          <section className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/40 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h5 className="text-sm font-semibold text-slate-900">Limpar identificadores</h5>
              <BadgeCodigo>apenas_numeros</BadgeCodigo>
            </div>
            <ResumoRegra
              oQueFaz={
                <>
                  Remove pontos, traços, barras, espaços e letras, preservando somente dígitos de <code>0</code> a <code>9</code> e mantendo zeros à esquerda.
                </>
              }
              quandoUsar="Para higienizar CPF, CNPJ, CNS, matrícula ou registro profissional que chega com máscara."
              comoConfigurar={
                <>
                  Selecione <strong>Converter ou formatar valor</strong> e escolha <code>apenas_numeros</code> em <strong>Função do catálogo</strong>.
                </>
              }
            />
            <Fluxo entrada={<code>"001.024-9"</code>} regra={<code>apenas_numeros</code>} saida={<code>"0010249"</code>} />
            <p className="text-xs leading-5 text-slate-600">
              A entrada deve ser texto JSON (entre aspas); números sem aspas geram <code>VALOR_INVALIDO</code>. Se o texto não contiver nenhum dígito, vale a marcação de <code>obrigatorio</code> da regra.
            </p>
          </section>

          <section className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/40 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h5 className="text-sm font-semibold text-slate-900">Converter texto em número</h5>
              <BadgeCodigo>para_decimal</BadgeCodigo>
            </div>
            <ResumoRegra
              oQueFaz={
                <>
                  Converte um texto numérico com vírgula ou ponto (com sinal <code>+</code> ou <code>-</code> opcional) em número JSON; se já vier como número, mantém o valor.
                </>
              }
              quandoUsar={
                <>
                  Quando o sistema legado envia resultados entre aspas (como <code>"92,4"</code>) e o FHIR exige número em <code>valueQuantity.value</code>.
                </>
              }
              comoConfigurar={
                <>
                  Selecione <strong>Converter ou formatar valor</strong> e escolha <code>para_decimal</code> em <strong>Função do catálogo</strong>.
                </>
              }
            />
            <Fluxo entrada={<code>"92,4"</code>} regra={<code>para_decimal</code>} saida={<code>92.4</code>} />
            <p className="text-xs leading-5 text-slate-600">
              Não inclua separador de milhar nem unidade no mesmo texto: valores como <code>"1.234,56"</code> ou <code>"92,4 mg/dL"</code> retornam <code>VALOR_INVALIDO</code>.
            </p>
          </section>

          <section className="space-y-3.5 rounded-lg border border-slate-200 bg-slate-50/40 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h5 className="text-sm font-semibold text-slate-900">Converter datas, horas e fusos</h5>
              <BadgeCodigo>formatar_data(...)</BadgeCodigo>
            </div>
            <ResumoRegra
              oQueFaz="Lê uma data ou data/hora textual no padrão de entrada, ajusta opcionalmente o fuso horário e formata no padrão de saída."
              quandoUsar={
                <>
                  Para adaptar datas como <code>birthDate</code>, horários de coleta em <code>Specimen</code> ou instantes com offset FHIR (<code>FHIR_DATE_TIME</code>).
                </>
              }
              comoConfigurar={
                <>
                  Escolha <code>formatar_data(...)</code> em <strong>Função do catálogo</strong> e ajuste de 2 a 4 argumentos em <strong>Parâmetro da transformação</strong>.
                </>
              }
            />

            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6">
              <li>
                <strong>Sem fuso:</strong> <code>formatar_data(formato_entrada, formato_saida)</code>
              </li>
              <li>
                <strong>Com fuso de origem posicional:</strong> <code>formatar_data(formato_entrada, formato_saida, America/Fortaleza)</code>
              </li>
              <li>
                <strong>Com fusos de origem e destino nomeados:</strong> <code>formatar_data(formato_entrada, formato_saida, zonaOrigem=America/Fortaleza, zonaDestino=UTC)</code>
              </li>
              <li>
                <strong>Somente fuso de destino (entrada já possui offset):</strong> <code>formatar_data(FHIR_DATE_TIME, formato_saida, zonaDestino=America/Fortaleza)</code>
              </li>
            </ul>

            <AvisoGuia tipo="atencao" titulo="Atenção · Validação estrita de calendário">
              <p>
                Use sempre <code>uuuu</code> para o ano (ex.: <code>dd/MM/uuuu</code>). Na validação estrita, <code>yyyy</code> só é aceito acompanhado da era <code>G</code>. Datas inexistentes como <code>29/02/2023</code> e horários inválidos na transição de horário de verão geram <code>VALOR_INVALIDO</code>.
              </p>
              <p>
                Diferencie maiúsculas e minúsculas (<code>MM</code> é mês; <code>mm</code> é minuto; <code>HH</code> é hora 00–23). Se um padrão contiver vírgula ou parênteses, envolva-o em <strong>aspas duplas</strong>.
              </p>
            </AvisoGuia>

            <div className="space-y-2">
              <h6 className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Símbolos mais usados
              </h6>
              <Tabela
                cabecalhos={['Símbolo', 'Significado', 'Exemplo']}
                linhas={FORMATOS_DATA_GUIA.map(([simbolo, significado, exemplo]) => [
                  <code>{simbolo}</code>,
                  significado,
                  <code>{exemplo}</code>,
                ])}
              />
            </div>

            <div className="space-y-4">
              {EXEMPLOS_DATA_GUIA.map(({ titulo, casos }) => (
                <div key={titulo} className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5">
                  <h6 className="text-sm font-semibold text-slate-900">{titulo}</h6>
                  {casos.map(({ titulo: variante, entrada, regra, saida, dica }) => (
                    <div key={regra} className="space-y-2 border-t border-slate-100 pt-2.5 first:border-0 first:pt-0">
                      {variante && <p className="text-xs font-semibold text-slate-700">{variante}</p>}
                      <Fluxo entrada={<code>{entrada}</code>} regra={<code>{regra}</code>} saida={<code>{saida}</code>} />
                      <p className="text-xs leading-5 text-slate-600">{dica}</p>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
        </CardAvancado>

        <CardAvancado
          titulo="Fórmulas com JSONata"
          identificador="EXPRESSAO"
          subtitulo="Combina campos do payload, filtra listas e aplica condições usando $valor e $raiz."
          aberto={abertos.EXPRESSAO}
          onAlternar={() => alternarCard('EXPRESSAO')}
        >
          <ResumoRegra
            oQueFaz="Calcula dinamicamente o valor de saída a partir de um ou mais campos do JSON de entrada."
            quandoUsar="Quando for preciso concatenar campos, extrair um item específico de uma lista por filtro ou aplicar lógica condicional."
            comoConfigurar={
              <>
                Selecione <strong>Aplicar fórmula JSONata</strong> no painel da regra, indique <code>caminhoOrigem</code> (ou <code>$</code>) e escreva a expressão em <strong>Expressão JSONata</strong>.
              </>
            }
          />

          <div className="space-y-2">
            <h5 className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
              Variáveis disponíveis na fórmula
            </h5>
            <Tabela
              cabecalhos={['Variável', 'O que representa', 'Exemplo prático']}
              linhas={VARIAVEIS_JSONATA_GUIA.map(([variavel, papel, exemplo]) => [
                <BadgeCodigo>{variavel}</BadgeCodigo>,
                papel,
                exemplo,
              ])}
            />
          </div>

          <AvisoGuia tipo="atencao" titulo="Atenção · Limites de segurança e desempenho">
            <p>
              Cada expressão pode ter até <strong>2.048 caracteres</strong>, tempo máximo de execução de <strong>250 ms</strong>, profundidade máxima de <strong>64 níveis</strong> e saída de até <strong>32.768 caracteres</strong>. A função dinâmica <code>$eval</code> é bloqueada.
            </p>
          </AvisoGuia>

          <div className="space-y-4">
            {EXEMPLOS_JSONATA_GUIA.map(
              ({ id, titulo, contexto, caminhoOrigem, caminhoDestino, entradaJson, formula, saidaEsperada, passos }) => (
                <article key={id} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/40 p-4">
                  <div className="space-y-1">
                    <h5 className="text-sm font-semibold text-slate-900">{titulo}</h5>
                    <p className="text-xs leading-5 text-slate-600">{contexto}</p>
                  </div>
                  <Trecho
                    titulo={`Entrada · ${titulo}`}
                    texto={JSON.stringify(entradaJson, null, 2)}
                  />
                  <Trecho titulo={`Expressão · ${titulo}`} texto={formula} />
                  <Fluxo
                    entrada={
                      <>
                        <code>{caminhoOrigem}</code>
                      </>
                    }
                    regra={
                      <>
                        Gravar resultado da expressão em <code>{caminhoDestino}</code>
                      </>
                    }
                    saida={<code>{saidaEsperada}</code>}
                  />
                  <ol className="list-decimal space-y-1 pl-5 text-xs leading-5 text-slate-700 sm:text-sm">
                    {passos.map((passo) => (
                      <li key={passo}>{passo}</li>
                    ))}
                  </ol>
                </article>
              )
            )}
          </div>

          <AvisoGuia tipo="dica" titulo="Dica · Como testar fórmulas no exercitador online">
            <p>
              Ao experimentar uma expressão fora da plataforma, cole o JSON de entrada à esquerda e substitua <code>$valor</code> pelo caminho direto do campo (ex.: <code>valueQuantity.value</code>) e <code>$raiz</code> por <code>$$</code>, pois <code>$valor</code> e <code>$raiz</code> são injetadas automaticamente durante a conversão.
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1">
              <a
                href="https://try.jsonata.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-blue-700 underline hover:text-blue-900"
              >
                Experimentar no Try JSONata (abre em nova aba)
              </a>
              <a
                href="https://docs.jsonata.org/overview.html"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-blue-700 underline hover:text-blue-900"
              >
                Documentação oficial do JSONata (abre em nova aba)
              </a>
            </div>
          </AvisoGuia>
        </CardAvancado>

        <CardAvancado
          titulo="Obrigatoriedade condicional"
          identificador="condicaoObrigatoriedade"
          subtitulo="Exige o preenchimento de um campo apenas quando uma condição booleana no payload for verdadeira."
          aberto={abertos.CONDICAO}
          onAlternar={() => alternarCard('CONDICAO')}
        >
          <ResumoRegra
            oQueFaz="Torna a exigência de um campo dependente do contexto do próprio JSON recebido."
            quandoUsar="Quando um dado é obrigatório em laudos liberados, mas pode faltar em resultados parciais ou cancelados."
            comoConfigurar={
              <>
                Marque <strong>Campo obrigatório na conversão</strong> (<code>obrigatorio: true</code>) e informe a expressão booleana em <strong>Condição de obrigatoriedade</strong>.
              </>
            }
          />

          <AvisoGuia tipo="atencao" titulo="Atenção · Três regras essenciais da condição">
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Requer <code>obrigatorio: true</code>:</strong> a sintaxe é sempre validada ao salvar, mas em tempo de conversão a condição só é avaliada se <code>obrigatorio</code> for <code>true</code>.
              </li>
              <li>
                <strong>Consulta pela raiz (sem <code>$valor</code>):</strong> referencie campos diretamente da raiz (ex.: <code>situacao = 'LIBERADO'</code>) ou via <code>$raiz</code>. A variável <code>$valor</code> não existe nesta propriedade.
              </li>
              <li>
                <strong>Retorno estritamente booleano:</strong> a expressão deve devolver <code>true</code> ou <code>false</code>; qualquer outro retorno (texto, número ou <code>null</code>) interrompe a conversão com <code>VALOR_INVALIDO</code>.
              </li>
            </ul>
          </AvisoGuia>

          <Trecho titulo="Condição · Resultado liberado" texto="situacao = 'LIBERADO'" />

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs font-semibold text-slate-900">
                Quando <code>situacao</code> é <code>"PARCIAL"</code> (retorna <code>false</code>)
              </p>
              <p className="text-xs leading-5 text-slate-700">
                Se <code>$.resultado</code> estiver ausente, a conversão prossegue sem erro e omite <code>valueQuantity.value</code> na saída.
              </p>
            </div>
            <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs font-semibold text-slate-900">
                Quando <code>situacao</code> é <code>"LIBERADO"</code> (retorna <code>true</code>)
              </p>
              <p className="text-xs leading-5 text-slate-700">
                O campo passa a ser exigido: se <code>$.resultado</code> estiver ausente ou vazio, a conversão falha com <code>CAMPO_OBRIGATORIO</code>.
              </p>
            </div>
          </div>
        </CardAvancado>
      </div>

      <div className="space-y-3 pt-2">
        <h4 className="text-base font-semibold text-slate-900">Exemplos JSON completos prontos para importar</h4>
        <p>
          Cada bloco abaixo é um <code>MapeamentoConfig</code> completo e válido. Clique em <strong>Copiar</strong>, salve como arquivo <code>.json</code> e use <strong>Importar para rascunho</strong> na aba <strong>Prévia do mapeamento</strong> para testar.
        </p>
        <Trecho
          titulo="Exemplo JSON · TRANSFORMACAO"
          texto={JSON.stringify(EXEMPLO_CONFIG_TRANSFORMACAO_GUIA, null, 2)}
        />
        <Trecho
          titulo="Exemplo JSON · EXPRESSAO"
          texto={JSON.stringify(EXEMPLO_CONFIG_EXPRESSAO_GUIA, null, 2)}
        />
        <Trecho
          titulo="Exemplo JSON · Obrigatoriedade condicional"
          texto={JSON.stringify(EXEMPLO_CONFIG_CONDICAO_GUIA, null, 2)}
        />
      </div>

      <div className="space-y-3 pt-2">
        <h4 className="text-base font-semibold text-slate-900">O que significa cada erro?</h4>
        <p>
          Use esta referência rápida quando <strong>Validar</strong> ou <strong>Testar</strong> apontar inconsistências na configuração ou no JSON de entrada:
        </p>
        <Tabela
          cabecalhos={['Código', 'O que aconteceu', 'Como corrigir']}
          linhas={ERROS_COMUNS_GUIA.map(([codigo, causa, ajuste]) => [
            <BadgeCodigo>{codigo}</BadgeCodigo>,
            causa,
            ajuste,
          ])}
        />
      </div>
    </Secao>
  );
}

function ExemploObservation({
  carregando,
  onCarregarExemplo,
  onFocarSecao,
}: Pick<Props, 'carregando' | 'onCarregarExemplo'> & { onFocarSecao: (id: SecaoId) => void }) {
  return (
    <Secao indice={4} onFocarSecao={onFocarSecao}>
      <p>
        Este exercício guiado converte um resultado laboratorial de glicose entre o formato legado e um recurso <code>Observation</code> no padrão FHIR R4.
      </p>

      <AvisoGuia tipo="dica" titulo="Dica · Rascunho seguro para praticar">
        <p>
          O botão abaixo atualiza <strong>apenas o rascunho em memória</strong> (substituindo <code>Observation</code> e preservando os demais recursos), sem alterar a configuração ativa no servidor. Ao terminar, clique em <strong>Descartar</strong> no topo da tela para restaurar o estado anterior.
        </p>
      </AvisoGuia>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="mapping-button mapping-button-primary"
          disabled={carregando}
          onClick={onCarregarExemplo}
        >
          Carregar exemplo de Observation no rascunho
        </button>
      </div>

      <p>
        Após carregar, clique em <strong>Validar</strong> e <strong>Testar</strong> para conferir a conversão de ida. Em seguida, alterne para <strong>FHIR → Legado</strong> e clique em <strong>Testar</strong> novamente para validar a volta.
      </p>

      <div className="space-y-2">
        <h4 className="text-base font-semibold text-slate-900">As seis regras de Legado → FHIR</h4>
        <Tabela
          cabecalhos={['Entrada', 'Regra aplicada', 'Destino e saída esperada']}
          linhas={[
            ['—', ROTULOS_CONVERSAO.CONSTANTE, <><code>resourceType</code> recebe <code>"Observation"</code></>],
            ['—', ROTULOS_CONVERSAO.CONSTANTE, <><code>code.coding[0].system</code> recebe <code>"http://loinc.org"</code></>],
            [
              <><code>$.codigoExame</code> (<code>"LAB-042"</code>)</>,
              <>Domínio <code>codigos_exames</code></>,
              <><code>code.coding[0].code</code> recebe <code>"2345-7"</code></>,
            ],
            [
              <><code>$.situacao</code> (<code>"LIBERADO"</code>)</>,
              <>Domínio <code>status_resultado</code></>,
              <><code>status</code> recebe <code>"final"</code></>,
            ],
            [
              <><code>$.resultado</code> (<code>92.4</code>)</>,
              ROTULOS_CONVERSAO.DIRETA,
              <><code>valueQuantity.value</code> recebe <code>92.4</code></>,
            ],
            [
              <><code>$.unidade</code> (<code>"mg/dL"</code>)</>,
              <>Cópia direta opcional</>,
              <><code>valueQuantity.unit</code> recebe <code>"mg/dL"</code></>,
            ],
          ]}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Trecho titulo="JSON Legado de entrada" texto={JSON.stringify(OBSERVATION_LEGADO_GUIA, null, 2)} />
        <Trecho titulo="JSON FHIR R4 esperado" texto={JSON.stringify(OBSERVATION_FHIR_GUIA, null, 2)} />
      </div>

      <Trecho
        titulo="MapeamentoConfig de Observation"
        texto={JSON.stringify(MAPEAMENTO_OBSERVATION_GUIA, null, 2)}
      />

      <div className="space-y-2">
        <h4 className="text-base font-semibold text-slate-900">Três cenários para experimentar</h4>
        <Tabela
          cabecalhos={['Cenário', 'Ajuste no JSON legado', 'Comportamento esperado']}
          linhas={[
            [
              'Resultado retificado',
              <>Altere <code>situacao</code> para <code>"RETIFICADO"</code> e <code>resultado</code> para <code>94.2</code>.</>,
              <><code>status</code> muda para <code>"corrected"</code> e <code>valueQuantity.value</code> recebe <code>94.2</code>.</>,
            ],
            [
              'Unidade omitida',
              <>Remova o campo opcional <code>unidade</code>.</>,
              <>A conversão conclui sem erro e omite <code>valueQuantity.unit</code> na saída.</>,
            ],
            [
              'Resultado obrigatório ausente',
              <>Remova o campo <code>resultado</code>.</>,
              <>A conversão interrompe e aponta <code>CAMPO_OBRIGATORIO</code> em <code>valueQuantity.value</code>.</>,
            ],
          ]}
        />
      </div>

      <div className="space-y-3 pt-1">
        <h4 className="text-base font-semibold text-slate-900">
          E se o laboratório usar vírgula decimal (<code>"92,4"</code> ↔ <code>92.4</code>)?
        </h4>
        <p>
          Quando o sistema legado trabalha com texto separado por vírgula e o FHIR exige número decimal JSON, configure cada sentido com a regra adequada:
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">Sentido Legado → FHIR</span>
              <BadgeCodigo>TRANSFORMACAO</BadgeCodigo>
            </div>
            <p className="text-xs leading-5 text-slate-700">
              Converte o texto <code>"92,4"</code> lido em <code>$.resultado</code> no número JSON <code>92.4</code> gravado em <code>valueQuantity.value</code>:
            </p>
            <Trecho titulo="Parâmetro · Legado → FHIR" texto="para_decimal" />
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">Sentido FHIR → Legado</span>
              <BadgeCodigo>EXPRESSAO</BadgeCodigo>
            </div>
            <p className="text-xs leading-5 text-slate-700">
              Transforma o número <code>92.4</code> de <code>$.valueQuantity.value</code> de volta no texto <code>"92,4"</code> em <code>resultado</code>:
            </p>
            <Trecho titulo="Fórmula · FHIR → Legado" texto={FORMULA_DECIMAL_REVERSA_GUIA} />
          </div>
        </div>
      </div>
    </Secao>
  );
}

type Props = {
  carregando: boolean;
  onCarregarExemplo: () => void;
  onAbrirAba: (aba: 'CAMPOS' | 'DOMINIOS' | 'PREVIA') => void;
};

export function MappingGuideTab({ carregando, onCarregarExemplo, onAbrirAba }: Props) {
  const [secaoAtiva, setSecaoAtiva] = useState<SecaoId>(SECOES[0][0]);
  const containerSecoesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const container = containerSecoesRef.current;
    if (!container) return;

    const secoes = Array.from(container.querySelectorAll<HTMLElement>('[data-guia-secao]'));
    if (secoes.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visivel = entries.find((entry) => entry.isIntersecting);
        const id = visivel?.target.getAttribute('data-guia-secao') as SecaoId | null;
        if (id) setSecaoAtiva(id);
      },
      { rootMargin: '-15% 0px -70% 0px', threshold: 0 }
    );

    for (const el of secoes) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section aria-labelledby="titulo-guia" className="rounded-xl border border-slate-200 bg-white">
      <header className="border-b border-slate-200 px-4 py-5 sm:px-6">
        <h2 id="titulo-guia" className="text-lg font-semibold text-slate-900">
          Como configurar um mapeamento
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Referência prática de caminhos, tipos de conversão, funções nativas e fórmulas JSONata no FHIR SUS+.
        </p>
      </header>

      <div className="grid gap-7 p-4 sm:p-6 xl:grid-cols-[12rem_minmax(0,1fr)]">
        <nav
          aria-label="Nesta página"
          className="self-start border-b border-slate-200 pb-4 xl:sticky xl:top-[calc(var(--mapping-context-height,0px)+1rem)] xl:border-r xl:border-b-0 xl:pr-3 xl:pb-0"
        >
          <ul className="flex flex-wrap gap-1 xl:flex-col">
            {SECOES.map(([id, titulo]) => {
              const ativa = secaoAtiva === id;
              return (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    aria-current={ativa ? 'location' : undefined}
                    onClick={() => {
                      setSecaoAtiva(id);
                      document.getElementById(id)?.focus({ preventScroll: true });
                    }}
                    className={`block rounded-md px-3 py-2 text-sm leading-5 transition-colors ${
                      ativa
                        ? 'border-l-2 border-blue-700 bg-blue-50 font-semibold text-blue-900'
                        : 'font-medium text-blue-700 hover:bg-blue-50'
                    }`}
                  >
                    {titulo}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <div ref={containerSecoesRef} className="min-w-0 max-w-4xl space-y-8 text-sm leading-6 text-slate-700">
          <Secao indice={0} onFocarSecao={setSecaoAtiva}>
            <p>
              O padrão <strong>FHIR R4</strong> estrutura informações clínicas de forma interoperável, enquanto cada sistema laboratorial (legado) organiza seus próprios campos. Configurar um mapeamento significa definir <strong>onde ler</strong> cada dado, <strong>como convertê-lo</strong> e <strong>onde gravá-lo</strong>.
            </p>

            <Tabela
              cabecalhos={['Recurso FHIR', 'O que ele guarda']}
              linhas={RECURSOS_OFICIAIS_FHIR.map((recurso) => [
                <BadgeCodigo>{recurso}</BadgeCodigo>,
                RECURSOS_GUIA[recurso],
              ])}
            />

            <Tabela
              cabecalhos={['Sentido na tela', 'JSON de entrada', 'JSON de saída', 'Lista no MapeamentoConfig']}
              linhas={[
                ['Legado → FHIR', 'Payload do laboratório', 'Recurso FHIR R4', <BadgeCodigo>toFHIR</BadgeCodigo>],
                ['FHIR → Legado', 'Recurso FHIR R4', 'Payload do laboratório', <BadgeCodigo>toLegado</BadgeCodigo>],
              ]}
            />

            <div className="flex flex-wrap gap-2">
              <button type="button" className="mapping-button" onClick={() => onAbrirAba('CAMPOS')}>
                Abrir Campos
              </button>
              <button type="button" className="mapping-button" onClick={() => onAbrirAba('DOMINIOS')}>
                Abrir Domínios
              </button>
              <button type="button" className="mapping-button" onClick={() => onAbrirAba('PREVIA')}>
                Abrir Prévia do mapeamento
              </button>
            </div>

            <div className="space-y-2">
              <h4 className="text-base font-semibold text-slate-900">Passo a passo no editor</h4>
              <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-blue-700">
                <li>
                  <strong>Selecione o recurso e o sentido</strong> na barra superior (por exemplo, <code>Observation</code> em <strong>Legado → FHIR</strong>).
                </li>
                <li>
                  <strong>Carregue um payload de referência.</strong> Em <strong>Carregar JSON</strong>, use <strong>JSON Legado</strong> para extrair os campos do laboratório e preparar testes de ida, ou <strong>Exemplo FHIR R4</strong> para testar a volta.
                </li>
                <li>
                  <strong>Inclua campos opcionais ausentes.</strong> Em <strong>Mapeamento de campos</strong>, clique em <strong>+ Campo legado</strong> quando quiser mapear um campo que não veio no arquivo de amostra.
                </li>
                <li>
                  <strong>Conecte origem e destino.</strong> Clique no campo da esquerda e no da direita para criar uma conexão, ou use <strong>+ Constante</strong> no destino para gravar um texto fixo. Clique em <strong>Editar</strong> na regra para ajustar parâmetros.
                </li>
                <li>
                  <strong>Valide e teste o rascunho.</strong> Use <strong>Validar</strong> para checar caminhos e campos obrigatórios e <strong>Testar</strong> para inspecionar o JSON convertido (identificado como <strong>Motor real</strong> quando conectado ao servidor ou <strong>Prévia local</strong> em modo offline).
                </li>
                <li>
                  <strong>Publique quando estiver pronto.</strong> Clique em <strong>Salvar mapeamento</strong> para gravar e ativar a configuração.
                </li>
              </ol>
            </div>
          </Secao>

          <Secao indice={1} onFocarSecao={setSecaoAtiva}>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base font-semibold text-slate-900">Onde ler o valor</h4>
                <BadgeCodigo>caminhoOrigem</BadgeCodigo>
              </div>
              <p>
                Os caminhos de leitura usam notação JSONPath iniciada por <code>$</code> (que representa o JSON de entrada completo). Use pontos para navegar em objetos aninhados e colchetes com índice a partir de zero (<code>[0]</code>, <code>[1]</code>) para acessar itens de listas.
              </p>
              <Trecho titulo="Exemplo de ServiceRequest" texto={JSON.stringify(PEDIDO_GUIA, null, 2)} />
              <Tabela
                cabecalhos={['Caminho de origem', 'Valor lido', 'Como interpretar']}
                linhas={CAMINHOS_GUIA.map(([origem, valor, leitura]) => [
                  <code>{origem}</code>,
                  <code>{valor}</code>,
                  leitura,
                ])}
              />
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base font-semibold text-slate-900">Onde escrever o valor</h4>
                <BadgeCodigo>caminhoDestino</BadgeCodigo>
              </div>
              <p>
                Os caminhos de escrita usam Dot Notation <strong>sem</strong> o símbolo <code>$</code> inicial, como <code>numeroPedido</code> ou <code>code.coding[0].code</code>. Objetos intermediários e listas são criados automaticamente na saída.
              </p>
              <Tabela
                cabecalhos={['Evite', 'Como fazer certo', 'Por quê']}
                linhas={CORRECOES_CAMINHOS_GUIA.map(([evite, use, motivo]) => [
                  <code>{evite}</code>,
                  <code>{use}</code>,
                  motivo,
                ])}
              />
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base font-semibold text-slate-900">Quando um campo é obrigatório</h4>
                <BadgeCodigo>obrigatorio</BadgeCodigo>
              </div>
              <p>
                Em <strong>Legado → FHIR</strong>, o asterisco (<code>*</code>) indica os elementos mínimos exigidos para o recurso selecionado. Quando houver alternativas ligadas por <strong>ou</strong> (como <code>subject.reference</code> ou <code>subject.display</code> em <code>ServiceRequest</code>), basta preencher uma delas.
              </p>
              <p>
                Na conversão, a propriedade booleana <code>obrigatorio</code> define o comportamento quando o valor de entrada está ausente, é <code>null</code> ou contém apenas espaços:
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <strong>Marcada (<code>true</code>):</strong> interrompe a conversão e retorna o erro <code>CAMPO_OBRIGATORIO</code>.
                </li>
                <li>
                  <strong>Desmarcada (<code>false</code>):</strong> segue normalmente e omite o campo vazio no JSON de saída.
                </li>
              </ul>
              <AvisoGuia tipo="dica" titulo="Dica · Zero e falso são valores válidos">
                <p>
                  O número <code>0</code> e o booleano <code>false</code> não são considerados vazios: ambos são preservados e gravados normalmente no JSON de saída.
                </p>
              </AvisoGuia>
            </div>
          </Secao>

          <RegrasBasicas onFocarSecao={setSecaoAtiva} />
          <RegrasAvancadas onFocarSecao={setSecaoAtiva} />
          <ExemploObservation
            carregando={carregando}
            onCarregarExemplo={onCarregarExemplo}
            onFocarSecao={setSecaoAtiva}
          />
        </div>
      </div>
    </section>
  );
}
