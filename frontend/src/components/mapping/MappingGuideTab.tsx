import { useState, type ReactNode } from 'react';
import {
  MAPEAMENTO_OBSERVATION_GUIA, OBSERVATION_FHIR_GUIA, OBSERVATION_LEGADO_GUIA,
} from '../../data/mappingGuideObservation';
import {
  CAMINHOS_GUIA, CORRECOES_CAMINHOS_GUIA, EXEMPLO_JSONATA_GUIA, EXEMPLOS_DATA_GUIA, FORMATOS_DATA_GUIA,
  FORMULA_DECIMAL_GUIA, FORMULAS_GUIA, PEDIDO_GUIA, RECURSOS_GUIA,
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

const TIPOS_BASICOS = ['DIRETA', 'CONSTANTE', 'DOMINIO'] as const;
const TIPOS_AVANCADOS = ['TRANSFORMACAO', 'EXPRESSAO'] as const;

function Trecho({ titulo, texto }: { titulo: string; texto: string }) {
  const [aviso, setAviso] = useState('');

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setAviso('Copiado!');
    } catch {
      setAviso('Selecione o texto para copiar.');
    }
  }

  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50">
      <div className="flex items-start justify-between gap-3 px-4 py-2.5">
        <p className="text-sm font-semibold text-slate-900">{titulo}</p>
        <div className="shrink-0 text-right">
          <button type="button" onClick={copiar} aria-label={`Copiar ${titulo.toLowerCase()}`}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50">
            Copiar
          </button>
          <span role="status" className={aviso ? 'block max-w-28 text-xs text-slate-700' : 'sr-only'}>
            {aviso}
          </span>
        </div>
      </div>
      <pre aria-label={titulo} tabIndex={0}
        className="max-h-80 overflow-auto whitespace-pre-wrap break-words border-t border-slate-200 p-4 text-xs leading-6 text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-600">
        <code>{texto}</code>
      </pre>
    </div>
  );
}

function Disponibilidade({ avancado = false }: { avancado?: boolean }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${avancado
      ? 'bg-amber-50 text-amber-900'
      : 'bg-blue-50 text-blue-800'}`}>
      {avancado ? 'Motor Java (Avançado)' : 'Disponível no Editor'}
    </span>
  );
}

function Tabela({ cabecalhos, linhas }: { cabecalhos: string[]; linhas: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full border-collapse text-left text-sm leading-5">
        <thead className="bg-slate-100 text-slate-900">
          <tr>{cabecalhos.map((titulo) => <th key={titulo} scope="col" className="px-3 py-2.5">{titulo}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {linhas.map((linha, indice) => (
            <tr key={indice}>{linha.map((celula, coluna) =>
              <td key={coluna} className="px-3 py-2.5 align-top">{celula}</td>
            )}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Fluxo({ entrada, regra, saida }: { entrada: ReactNode; regra: ReactNode; saida: ReactNode }) {
  return (
    <dl className="grid gap-px overflow-hidden rounded-md border border-slate-200 bg-slate-200 sm:grid-cols-[1fr_1.8fr_1fr]">
      {([
        ['Entrada', entrada], ['Regra', regra], ['Saída', saida],
      ] as const).map(([rotulo, valor]) => (
        <div key={rotulo} className="min-w-0 bg-slate-50 px-3 py-2.5">
          <dt className="text-xs font-semibold text-slate-600">{rotulo}</dt>
          <dd className="mt-0.5 text-sm leading-5">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

function Secao({ indice, children }: { indice: 0 | 1 | 2 | 3 | 4; children: ReactNode }) {
  const [id, titulo] = SECOES[indice];
  return (
    <section aria-labelledby={id} className="space-y-4 border-t border-slate-200 pt-7 first:border-0 first:pt-0">
      <h3 id={id} tabIndex={-1} className="scroll-mt-5 text-xl font-semibold text-slate-900">{titulo}</h3>
      {children}
    </section>
  );
}

function TopicoAvancado({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="rounded-lg border border-slate-200">
      <summary className="cursor-pointer rounded-lg bg-slate-50 px-4 py-3 font-semibold text-slate-900 hover:bg-slate-100">
        {titulo}
      </summary>
      <div className="space-y-4 border-t border-slate-200 p-4 sm:p-5">{children}</div>
    </details>
  );
}

function RegrasBasicas() {
  return (
    <Secao indice={2}>
      <p>Escolha a regra pelo que você quer que aconteça com o valor.</p>
      <Tabela cabecalhos={['Tipo de conversão', 'Nome no JSON', 'Onde usar']} linhas={[
        ...TIPOS_BASICOS.map((tipo) => [ROTULOS_CONVERSAO[tipo], <code>{tipo}</code>, <Disponibilidade />]),
        ...TIPOS_AVANCADOS.map((tipo) => [ROTULOS_CONVERSAO[tipo], <code>{tipo}</code>, <Disponibilidade avancado />]),
      ]} />

      <div className="space-y-3">
        <article className="space-y-3 rounded-lg border border-slate-200 p-4">
          <h4 className="font-semibold text-slate-900">{ROTULOS_CONVERSAO.DIRETA}</h4>
          <p>Copia o valor como chegou. O número <code>92.4</code>, o texto <code>"001"</code> e o valor <code>false</code> mantêm seus tipos.</p>
          <Fluxo entrada={<code>"mg/dL"</code>} regra={<><code>$.unidade</code> → <code>valueQuantity.unit</code></>}
            saida={<code>"mg/dL"</code>} />
          <p><strong>Aplicar inversa automaticamente</strong> cria a cópia no sentido contrário. A opção fica indisponível quando a origem é o documento inteiro (<code>$</code>).</p>
        </article>

        <article className="space-y-3 rounded-lg border border-slate-200 p-4">
          <h4 className="font-semibold text-slate-900">{ROTULOS_CONVERSAO.CONSTANTE}</h4>
          <p>Use <strong>+ Constante</strong> no destino para escrever sempre o mesmo texto. Você pode preencher <code>resourceType</code> com <code>"Observation"</code> ou <code>code.coding[0].system</code> com <code>"http://loinc.org"</code>.</p>
          <Fluxo entrada="A regra independe da entrada" regra={<>Gravar texto em <code>resourceType</code></>}
            saida={<code>"Observation"</code>} />
        </article>

        <article className="space-y-3 rounded-lg border border-slate-200 p-4">
          <h4 className="font-semibold text-slate-900">{ROTULOS_CONVERSAO.DOMINIO}</h4>
          <p>Uma tabela de domínio associa os códigos usados em cada sistema. Em <strong>Domínios</strong>, clique em <strong>Novo domínio</strong>, informe um nome, adicione os pares em <strong>+ Equivalência</strong> e clique em <strong>Aplicar domínio</strong>. Depois, escolha a tabela na regra.</p>
          <Fluxo entrada={<code>"LAB-042"</code>} regra={<>Consultar a tabela <code>codigos_exames</code></>}
            saida={<code>"2345-7"</code>} />
          <p>A busca diferencia maiúsculas e minúsculas. Um código informado que esteja fora da tabela gera <code>CODIGO_SEM_EQUIVALENCIA</code>. Ao escrever um código FHIR, preencha também o campo <code>system</code> com o endereço do sistema de códigos correspondente.</p>
          <dl className="space-y-2 border-t border-slate-200 pt-3">
            <div>
              <dt className="font-semibold text-slate-900">Ida e volta no motor Java</dt>
              <dd>O motor procura primeiro na coluna de origem. Se precisar buscar na coluna de destino, a mesma tabela funciona quando há uma única correspondência. Se dois códigos de origem apontarem para o mesmo destino, a busca inversa gera <code>CONFIGURACAO_INVALIDA</code>.</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">Ida e volta na simulação do editor</dt>
              <dd>A simulação procura na coluna de origem. Ao marcar <strong>Aplicar inversa automaticamente</strong>, o editor cria uma tabela com as colunas trocadas, como <code>codigos_exames_inverso</code>. A geração é bloqueada se a volta for ambígua.</dd>
            </div>
          </dl>
        </article>
      </div>
    </Secao>
  );
}

function RegrasAvancadas() {
  return (
    <Secao indice={3}>
      <Disponibilidade avancado />
      <p>As regras de transformação e de fórmula são executadas pelo motor Java. Elas aparecem como <strong>Planejado</strong> no editor visual. A função de data e hora exige uma versão do motor compatível com <code>formatar_data</code>.</p>

      <TopicoAvancado titulo="Converter ou formatar valor (TRANSFORMACAO)">
        <p>Esta regra aplica uma das três funções prontas do motor Java ao valor de um campo de entrada.
          No JSON da regra, informe a função em <code>parametroConversao</code>.</p>

        <section className="space-y-3 border-t border-slate-200 pt-4">
          <h4 className="font-semibold text-slate-900"><code>apenas_numeros</code> — Limpar identificadores</h4>
          <p>Remove pontos, traços, barras, espaços e letras, deixando só os dígitos de <code>0</code> a <code>9</code>.
            A saída continua sendo um texto no JSON, com os zeros à esquerda preservados.</p>
          <p>Use em CPFs, CNPJs, registros profissionais como CRM ou CRBM e outros códigos numéricos que chegam formatados.
            Veja um exemplo de identificador em <code>Practitioner</code>.</p>
          <Fluxo entrada={<code>"001.024"</code>} regra={<code>apenas_numeros</code>} saida={<code>"001024"</code>} />
          <p>A entrada precisa ser texto, entre aspas no JSON. Um número sem aspas gera <code>VALOR_INVALIDO</code>.
            Se a limpeza deixar o texto sem dígitos, vale a opção <code>obrigatorio</code>. Um campo obrigatório
            gera <code>CAMPO_OBRIGATORIO</code>, e um campo opcional fica fora da saída.</p>
        </section>

        <section className="space-y-3 border-t border-slate-200 pt-4">
          <h4 className="font-semibold text-slate-900"><code>para_decimal</code> — Converter texto em número</h4>
          <p>Converte texto com vírgula ou ponto decimal em número JSON, sem aspas. O sinal <code>+</code> ou <code>-</code> é
            opcional. Se o valor já chegou como número, a função o preserva.</p>
          <p>Use quando o legado envia um resultado entre aspas ou com vírgula decimal. Em <code>Observation</code>,
            por exemplo, <code>valueQuantity.value</code> espera um número.</p>
          <Fluxo entrada={<code>"92,4"</code>} regra={<code>para_decimal</code>} saida={<code>92.4</code>} />
          <p>Envie a unidade em um campo separado e deixe o separador de milhar de fora. Entradas como
            <code>"1.234,56"</code> e <code>"92,4 mg/dL"</code> geram <code>VALOR_INVALIDO</code>.</p>
        </section>

        <section className="space-y-3 border-t border-slate-200 pt-4">
          <h4 className="font-semibold text-slate-900"><code>formatar_data(...)</code> — Converter datas, horas e fusos</h4>
          <p>Use quando a data ou a hora chega em um formato diferente do que o destino espera, ou quando é preciso mudar o fuso.
            O primeiro formato descreve como ler a entrada. O segundo indica como escrever a saída.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>Sem fuso</strong> <code>formatar_data(formato_entrada, formato_saida)</code></li>
            <li><strong>Com fusos</strong> <code>formatar_data(formato_entrada, formato_saida, fuso_origem, fuso_destino)</code></li>
          </ul>
          <p>Se precisar informar somente o fuso de destino, use <code>zonaDestino=</code>. As maiúsculas e minúsculas
            importam. Use <code>MM</code> para mês, <code>mm</code> para minutos e <code>HH</code> para a hora no relógio de 24 horas.</p>
          <h5 className="font-semibold text-slate-900">Dicionário de letras</h5>
          <Tabela cabecalhos={['Símbolo', 'Significado', 'Exemplo']} linhas={
            FORMATOS_DATA_GUIA.map(([simbolo, significado, exemplo]) => [<code>{simbolo}</code>, significado, <code>{exemplo}</code>])
          } />
          <div className="space-y-4">
            {EXEMPLOS_DATA_GUIA.map(({ titulo, casos }) => (
              <div key={titulo} className="space-y-3">
                <h5 className="font-semibold text-slate-900">{titulo}</h5>
                {casos.map(({ titulo: variante, entrada, regra, saida, dica }) => (
                  <div key={regra} className="space-y-2">
                    {variante && <h6 className="font-semibold text-slate-900">{variante}</h6>}
                    <Fluxo entrada={<code>{entrada}</code>} regra={<code>{regra}</code>} saida={<code>{saida}</code>} />
                    <p>{dica}</p>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <h5 className="font-semibold text-slate-900">Erros comuns</h5>
          <Tabela cabecalhos={['Problema', 'Mensagem', 'O que revisar']} linhas={[
            ['Nome incorreto, vírgula sobrando ou fuso inexistente', <code>CONFIGURACAO_INVALIDA</code>, 'Confira a escrita da chamada e o nome do fuso.'],
            ['Data inexistente ou hora fora do intervalo', <code>VALOR_INVALIDO</code>, <>Confira valores como <code>29/02/2023</code> e <code>24:30:00</code>.</>],
            [<>Entrada incompleta para <code>FHIR_DATE_TIME</code></>, <code>VALOR_INVALIDO</code>, 'Informe data e hora com segundos. Se a entrada não tiver fuso, indique o fuso de origem.'],
          ]} />
        </section>
      </TopicoAvancado>

      <TopicoAvancado titulo="Fórmulas com JSONata">
        <p>JSONata funciona como as fórmulas de uma planilha, aplicadas a um documento JSON. Uma fórmula pode juntar textos, buscar um item em uma lista ou escolher um valor conforme o conteúdo da entrada. O motor aceita fórmulas de até 2.048 caracteres.</p>
        <Trecho titulo="JSON para praticar" texto={JSON.stringify(EXEMPLO_JSONATA_GUIA, null, 2)} />
        <dl className="space-y-2">
          <div><dt className="inline font-semibold"><code>$valor</code></dt>
            <dd className="inline"> é o valor que a regra leu. Com a origem <code>$.valueQuantity.value</code>, ele vale <code>92.4</code> neste exemplo.</dd></div>
          <div><dt className="inline font-semibold"><code>$raiz</code></dt>
            <dd className="inline"> é o JSON inteiro. Use <code>$raiz.status</code> para verificar o status enquanto trabalha com o resultado numérico.</dd></div>
          <div><dt className="inline font-semibold"><code>$</code></dt>
            <dd className="inline"> é o item atual da fórmula. Dentro de um filtro de lista, ele representa o item que está sendo conferido naquele momento.</dd></div>
        </dl>
        <div className="space-y-5">
          {FORMULAS_GUIA.map(({ titulo, entrada, formula, saida, passos }) => (
            <article key={titulo} className="space-y-2 border-t border-slate-200 pt-4">
              <h4 className="font-semibold text-slate-900">{titulo}</h4>
              <Fluxo entrada={<code>{entrada}</code>} regra={titulo} saida={<code>{saida}</code>} />
              <Trecho titulo={`Fórmula · ${titulo}`} texto={formula} />
              <ol className="list-decimal space-y-1 pl-5">{passos.map((passo) => <li key={passo}>{passo}</li>)}</ol>
            </article>
          ))}
        </div>
        <p>No exercitador online, cole o JSON à esquerda. Se a fórmula usar <code>$valor</code>, substitua-o pelo caminho direto, como <code>valueQuantity.value</code>. O FHIR SUS+ fornece essa variável durante a conversão.</p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <a href="https://try.jsonata.org/" className="font-medium text-blue-700 underline">Experimentar no Try JSONata</a>
          <a href="https://docs.jsonata.org/overview.html" className="font-medium text-blue-700 underline">Documentação oficial do JSONata</a>
        </div>
      </TopicoAvancado>
    </Secao>
  );
}

function ExemploObservation({ carregando, onCarregarExemplo }: Pick<Props, 'carregando' | 'onCarregarExemplo'>) {
  return (
    <Secao indice={4}>
      <p>Este exercício transforma um resultado do laboratório em FHIR. O botão carrega as regras e as entradas de teste nos dois sentidos. As regras de <code>Observation</code> no rascunho são substituídas, e os outros recursos são preservados.</p>
      <button type="button" className="mapping-button mapping-button-primary" disabled={carregando}
        onClick={onCarregarExemplo}>Carregar exemplo de Observation no rascunho</button>
      <p>Depois de carregar, clique em <strong>Validar</strong> e <strong>Testar</strong>. Compare a saída com o exemplo abaixo. Para testar a volta, selecione <strong>FHIR → Legado</strong> e clique em <strong>Testar</strong> novamente.</p>
      <h4 className="font-semibold text-slate-900">As seis regras de Legado → FHIR</h4>
      <Tabela cabecalhos={['Entrada', 'Regra', 'Destino e valor de saída']} linhas={[
        ['—', ROTULOS_CONVERSAO.CONSTANTE, <><code>resourceType</code> recebe <code>"Observation"</code></>],
        ['—', ROTULOS_CONVERSAO.CONSTANTE, <><code>code.coding[0].system</code> recebe <code>"http://loinc.org"</code></>],
        [<><code>$.codigoExame</code> com <code>"LAB-042"</code></>, <>Consultar <code>codigos_exames</code></>,
          <><code>code.coding[0].code</code> recebe <code>"2345-7"</code></>],
        [<><code>$.situacao</code> com <code>"LIBERADO"</code></>, <>Consultar <code>status_resultado</code></>,
          <><code>status</code> recebe <code>"final"</code></>],
        [<><code>$.resultado</code> com <code>92.4</code></>, ROTULOS_CONVERSAO.DIRETA,
          <><code>valueQuantity.value</code> recebe <code>92.4</code></>],
        [<><code>$.unidade</code> com <code>"mg/dL"</code></>, 'Copiar valor opcional',
          <><code>valueQuantity.unit</code> recebe <code>"mg/dL"</code></>],
      ]} />

      <div className="grid gap-3 lg:grid-cols-2">
        <Trecho titulo="JSON Legado de entrada" texto={JSON.stringify(OBSERVATION_LEGADO_GUIA, null, 2)} />
        <Trecho titulo="JSON FHIR R4 esperado" texto={JSON.stringify(OBSERVATION_FHIR_GUIA, null, 2)} />
      </div>
      <Trecho titulo="MapeamentoConfig de Observation" texto={JSON.stringify(MAPEAMENTO_OBSERVATION_GUIA, null, 2)} />

      <h4 className="font-semibold text-slate-900">Três testes para praticar</h4>
      <Tabela cabecalhos={['Cenário', 'Ajuste na entrada legada', 'Saída esperada']} linhas={[
        ['Resultado retificado', <>Use <code>"RETIFICADO"</code> em <code>situacao</code> e <code>94.2</code> em <code>resultado</code>.</>,
          <><code>status</code> vira <code>"corrected"</code> e <code>valueQuantity.value</code> recebe <code>94.2</code>.</>],
        ['Sem unidade', <>Remova <code>unidade</code>.</>, <>A saída omite <code>valueQuantity.unit</code>.</>],
        ['Sem resultado', <>Remova <code>resultado</code>.</>, <>A conversão aponta <code>CAMPO_OBRIGATORIO</code> em <code>valueQuantity.value</code>.</>],
      ]} />
      <p>Se o legado enviar o resultado como texto, por exemplo <code>"92,4"</code>, use
        uma <code>EXPRESSAO</code> no motor Java. A fórmula <code>{FORMULA_DECIMAL_GUIA}</code> troca a vírgula por ponto
        e converte o texto para o número <code>92.4</code>.</p>
    </Secao>
  );
}

type Props = {
  carregando: boolean;
  onCarregarExemplo: () => void;
  onAbrirAba: (aba: 'CAMPOS' | 'DOMINIOS' | 'PREVIA') => void;
};

export function MappingGuideTab({ carregando, onCarregarExemplo, onAbrirAba }: Props) {
  return (
    <section aria-labelledby="titulo-guia" className="rounded-xl border border-slate-200 bg-white">
      <header className="border-b border-slate-200 px-4 py-5 sm:px-6">
        <h2 id="titulo-guia" className="text-lg font-semibold text-slate-900">Como configurar um mapeamento</h2>
      </header>

      <div className="grid gap-7 p-4 sm:p-6 xl:grid-cols-[11rem_minmax(0,1fr)]">
        <nav aria-label="Nesta página" className="self-start border-b border-slate-200 pb-4 xl:sticky xl:top-[calc(var(--mapping-context-height,0px)+1rem)] xl:border-b-0 xl:border-r xl:pb-0 xl:pr-3">
          <ul className="flex flex-wrap gap-1 xl:flex-col">
            {SECOES.map(([id, titulo]) => (
              <li key={id}>
                <a href={`#${id}`} onClick={() => document.getElementById(id)?.focus({ preventScroll: true })}
                  className="block rounded-md px-3 py-2 text-sm font-medium leading-5 text-blue-700 hover:bg-blue-50">
                  {titulo}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 max-w-4xl space-y-7 text-sm leading-6 text-slate-700">
          <Secao indice={0}>
            <p>FHIR é um padrão para organizar e trocar dados de saúde. O sistema já usado pelo laboratório, chamado de legado,
              organiza esses dados de outra forma. Mapear é indicar de onde ler uma informação, o que fazer com ela e onde gravá-la.</p>
            <Tabela cabecalhos={['Recurso FHIR', 'O que ele guarda']} linhas={
              RECURSOS_OFICIAIS_FHIR.map((recurso) => [<code>{recurso}</code>, RECURSOS_GUIA[recurso]])
            } />
            <Tabela cabecalhos={['Sentido', 'Entrada', 'Saída', 'Lista no JSON']} linhas={[
              ['Legado → FHIR', 'JSON do laboratório', 'Recurso FHIR', <code>toFHIR</code>],
              ['FHIR → Legado', 'Recurso FHIR', 'JSON do laboratório', <code>toLegado</code>],
            ]} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="mapping-button" onClick={() => onAbrirAba('CAMPOS')}>Abrir Campos</button>
              <button type="button" className="mapping-button" onClick={() => onAbrirAba('DOMINIOS')}>Abrir Domínios</button>
              <button type="button" className="mapping-button" onClick={() => onAbrirAba('PREVIA')}>Abrir Prévia do mapeamento</button>
            </div>
            <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-blue-700">
              <li><strong>Escolha o recurso e o sentido</strong> no topo da tela. Para praticar, selecione <code>Observation</code> e <strong>Legado → FHIR</strong>.</li>
              <li><strong>Carregue um JSON de exemplo.</strong> JSON é um formato de texto que organiza os dados por campos. Em <strong>Carregar JSON</strong>, a opção <strong>JSON Legado</strong> preenche a coluna do legado e prepara um teste de ida. <strong>Exemplo FHIR R4</strong> prepara um teste de volta.</li>
              <li><strong>Adicione campos que faltaram.</strong> Em <strong>Mapeamento de campos</strong>, use <strong>+ Campo legado</strong> se um campo opcional estiver ausente no exemplo.</li>
              <li><strong>Ligue origem e destino.</strong> Selecione o campo da esquerda e o da direita, escolha a regra e clique em <strong>Aplicar regra</strong>. Para texto fixo, use <strong>+ Constante</strong> no destino.</li>
              <li><strong>Valide e teste.</strong> Confira o mapeamento em <strong>Prévia do mapeamento</strong> e use <strong>Validar</strong> e <strong>Testar</strong> no topo. No modo de demonstração ou quando o servidor informa que a operação de teste está indisponível, o editor simula a conversão localmente e identifica a simulação no resultado.</li>
              <li><strong>Salve.</strong> Use <strong>Salvar mapeamento</strong> para gravar a configuração. Quando estiver conectado ao servidor de configuração, o salvamento também ativa a versão.</li>
            </ol>
          </Secao>

          <Secao indice={1}>
            <h4 className="font-semibold text-slate-900">Onde ler o valor</h4>
            <p>Pense em pastas e gavetas. No caminho de origem (<code>caminhoOrigem</code>, em JSONPath), <code>$</code> é a pasta principal, ou seja, todo o JSON de entrada. O ponto abre um campo e os colchetes escolhem um item da lista. A primeira posição é <code>[0]</code> e a segunda é <code>[1]</code>.</p>
            <Trecho titulo="Exemplo de ServiceRequest" texto={JSON.stringify(PEDIDO_GUIA, null, 2)} />
            <Tabela cabecalhos={['Caminho de origem', 'Valor lido', 'Como ler']} linhas={
              CAMINHOS_GUIA.map(([origem, valor, leitura]) => [<code>{origem}</code>, <code>{valor}</code>, leitura])
            } />

            <h4 className="font-semibold text-slate-900">Onde escrever o valor</h4>
            <p>No caminho de destino (<code>caminhoDestino</code>), comece pelo nome do primeiro campo, como <code>numeroPedido</code> ou <code>code.coding[0].code</code>. Use o símbolo <code>$</code> apenas na leitura. O sistema cria os objetos e as listas da saída à medida que grava os campos.</p>
            <Tabela cabecalhos={['Evite', 'Como fazer certo', 'Por quê']} linhas={
              CORRECOES_CAMINHOS_GUIA.map(([evite, use, motivo]) => [<code>{evite}</code>, <code>{use}</code>, motivo])
            } />

            <h4 className="font-semibold text-slate-900">Quando um campo é obrigatório</h4>
            <p>Em <strong>Legado → FHIR</strong>, o asterisco marca os campos que o botão <strong>Validar</strong> verifica no recurso selecionado. Quando a validação mostra dois caminhos ligados por <strong>ou</strong>, basta mapear um deles. Por exemplo, <code>subject.reference</code> ou <code>subject.display</code> preenche o requisito de <code>subject</code> em <code>ServiceRequest</code>.</p>
            <p>Use a opção <strong>Campo obrigatório</strong> da regra para decidir o que acontece durante a conversão quando o valor estiver ausente, for <code>null</code> ou for um texto vazio ou só com espaços.</p>
            <ul className="list-disc space-y-1 pl-5">
              <li><strong>Marcada (<code>true</code>).</strong> A conversão para e informa <code>CAMPO_OBRIGATORIO</code>.</li>
              <li><strong>Desmarcada (<code>false</code>).</strong> A conversão segue e omite o campo na saída.</li>
            </ul>
            <p><code>0</code> e <code>false</code> são valores válidos e seguem normalmente para a saída em uma regra de cópia.</p>
          </Secao>

          <RegrasBasicas />
          <RegrasAvancadas />
          <ExemploObservation carregando={carregando} onCarregarExemplo={onCarregarExemplo} />
        </div>
      </div>
    </section>
  );
}
