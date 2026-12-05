import { useLayoutEffect, useRef, useState } from 'react';
import { AuditPanel } from './components/audit/AuditPanel';
import { LoginScreen } from './components/auth/LoginScreen';
import { AppShell, type SecaoPlataforma } from './components/layout/AppShell';
import { UsersPanel } from './components/users/UsersPanel';
import { DomainsTab } from './components/mapping/DomainsTab';
import { JsonPreviewTab } from './components/mapping/JsonPreviewTab';
import { LoadJsonModal } from './components/mapping/LoadJsonModal';
import { MappingCanvas } from './components/mapping/MappingCanvas';
import { MappingGuideTab } from './components/mapping/MappingGuideTab';
import { ReactivateVersionModal } from './components/mapping/ReactivateVersionModal';
import { ResultCard } from './components/mapping/ResultCard';
import { RuleDrawer } from './components/mapping/RuleDrawer';
import { UnsavedChangesDialog } from './components/mapping/UnsavedChangesDialog';
import { FHIR_CATALOG } from './data/fhirCatalog';
import { useAuthSession } from './hooks/useAuthSession';
import { useMappingWorkspace } from './hooks/useMappingWorkspace';
import { authGateway, type AuthGateway } from './services/authApi';
import { mappingGateway, type MappingGateway } from './services/mappingGateway';
import {
  RECURSOS_OFICIAIS_FHIR,
  type RecursoFhir,
  type RegraCampo,
  type SentidoTipo,
} from './types/domain';
import type { AlvoNavegacaoErro, IdentidadeUsuario } from './types/ui';
import { obterRegrasDoSentido } from './utils/mappingValidation';

interface RegraEmEdicaoContexto {
  recurso: RecursoFhir;
  sentido: SentidoTipo;
  regra: RegraCampo;
  nova?: boolean;
}

const ABAS = [
  ['CAMPOS', 'Mapeamento de campos'],
  ['DOMINIOS', 'Domínios'],
  ['PREVIA', 'Prévia do mapeamento'],
  ['GUIA', 'Guia do mapeamento'],
] as const;

interface AppProps {
  auth?: AuthGateway;
  gateway?: MappingGateway;
}

export function App({ auth = authGateway, gateway = mappingGateway }: AppProps = {}) {
  const sessao = useAuthSession(auth);

  if (sessao.statusSessao === 'VERIFICANDO') {
    return (
      <div className="min-h-screen grid place-items-center bg-[#F8FAFC] p-6 text-sm font-medium text-slate-700">
        Verificando credenciais...
      </div>
    );
  }

  if (sessao.statusSessao === 'DESAUTENTICADO') {
    return (
      <LoginScreen
        erro={sessao.erroAuth}
        carregando={sessao.autenticando}
        onEntrar={sessao.entrar}
        onLimparErro={sessao.limparErroAuth}
      />
    );
  }

  return (
    <AuthenticatedWorkspace
      key={sessao.identidade?.usuario ?? 'modo-demo'}
      auth={auth}
      gateway={gateway}
      identidade={sessao.identidade}
      onSair={sessao.statusSessao === 'AUTENTICADO' ? sessao.sair : undefined}
    />
  );
}

interface AuthenticatedWorkspaceProps {
  auth: AuthGateway;
  gateway: MappingGateway;
  identidade: IdentidadeUsuario | null;
  onSair?: () => void;
}

function AuthenticatedWorkspace({
  auth,
  gateway,
  identidade,
  onSair,
}: AuthenticatedWorkspaceProps) {
  const ws = useMappingWorkspace(gateway, FHIR_CATALOG);
  const [secaoPlataforma, setSecaoPlataforma] = useState<SecaoPlataforma>('MAPEAMENTO');
  const [abaAtiva, setAbaAtiva] = useState<(typeof ABAS)[number][0]>('CAMPOS');
  const [modalJsonAberto, setModalJsonAberto] = useState(false);
  const [modalReativarAberto, setModalReativarAberto] = useState(false);
  const [edicaoAtual, setEdicaoAtual] = useState<RegraEmEdicaoContexto | null>(null);
  const barraContextoRef = useRef<HTMLElement>(null);
  const secoesRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const barra = barraContextoRef.current;
    if (!barra) return;

    const estiloDocumento = document.documentElement.style;
    const atualizarAltura = () => {
      estiloDocumento.setProperty('--mapping-context-height', `${barra.getBoundingClientRect().height}px`);
    };

    atualizarAltura();
    const observer = new ResizeObserver(atualizarAltura);
    observer.observe(barra);
    return () => {
      observer.disconnect();
      estiloDocumento.removeProperty('--mapping-context-height');
    };
  }, []);

  function abrirAba(aba: (typeof ABAS)[number][0]) {
    setEdicaoAtual(null);
    setAbaAtiva(aba);
  }

  const regrasAtuais = obterRegrasDoSentido(ws.draftConfig, ws.recursoAtual, ws.sentidoAtual);
  const resultado = ws.resultadoOperacao;
  const exibirResultado = resultado && (
    resultado.acao !== 'IMPORTAR' || abaAtiva === 'PREVIA' ||
    resultado.erros.some(({ local }) => local === 'API (Importar e Ativar)')
  );
  const novaRegra = edicaoAtual?.nova === true;

  const regraEmEdicao =
    edicaoAtual &&
    edicaoAtual.recurso === ws.recursoAtual &&
    edicaoAtual.sentido === ws.sentidoAtual &&
    (novaRegra || regrasAtuais.some((r) => r.caminhoDestino === edicaoAtual.regra.caminhoDestino))
      ? edicaoAtual.regra
      : null;

  const tabelaDaRegra =
    regraEmEdicao?.tipoConversao === 'DOMINIO'
      ? ws.draftConfig.dominios.find((d) => d.nome === regraEmEdicao.parametroConversao)
      : undefined;

  const handleLocalizarErro = (alvo: AlvoNavegacaoErro) => {
    const recursoAlvo = alvo.recurso ?? ws.recursoAtual;
    const sentidoAlvo = alvo.sentido ?? ws.sentidoAtual;
    ws.navegarParaContexto(recursoAlvo, sentidoAlvo);
    setAbaAtiva('CAMPOS');

    const regrasAlvo = obterRegrasDoSentido(ws.draftConfig, recursoAlvo, sentidoAlvo);
    const regraEncontrada =
      alvo.indiceRegra !== undefined
        ? regrasAlvo[alvo.indiceRegra]
        : alvo.caminhoDestino
        ? regrasAlvo.find((r) => r.caminhoDestino === alvo.caminhoDestino)
        : undefined;

    if (regraEncontrada) {
      setEdicaoAtual({
        recurso: recursoAlvo,
        sentido: sentidoAlvo,
        regra: regraEncontrada,
      });
    } else {
      setEdicaoAtual(null);
    }
  };

  return (
    <AppShell
      secaoAtiva={secaoPlataforma}
      onSelecionarSecao={(novaSecao) => {
        setEdicaoAtual(null);
        setSecaoPlataforma(novaSecao);
      }}
      identidade={identidade}
      onSair={onSair}
    >
      {secaoPlataforma === 'AUDITORIA' ? (
        <AuditPanel gateway={auth} identidade={identidade} />
      ) : secaoPlataforma === 'CONTAS' ? (
        <UsersPanel gateway={auth} identidade={identidade} />
      ) : (
        <>
      <header
        ref={barraContextoRef}
        className="mapping-context-bar sticky top-0 z-20 -mx-4 flex flex-col gap-1.5 border-b border-slate-200 bg-white px-3 py-2 shadow-[0_2px_6px_rgba(15,23,42,0.05)] sm:-mx-6 sm:gap-2 sm:px-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:gap-y-2">
          <h1 className="text-lg font-bold leading-tight text-slate-900 sm:text-[22px]">Mapeamento De-Para</h1>
          <div className="grid w-full grid-cols-2 items-center gap-1 min-[375px]:flex min-[375px]:flex-wrap sm:w-auto sm:gap-2">
            <button
              type="button"
              onClick={() => setModalJsonAberto(true)}
              className="mapping-button"
            >
              Carregar JSON
            </button>
            <button
              type="button"
              disabled={ws.carregando}
              onClick={ws.validarMapeamento}
              className="mapping-button"
            >
              Validar
            </button>
            <button
              type="button"
              disabled={ws.carregando}
              onClick={ws.testarMapeamento}
              className="mapping-button"
            >
              Testar
            </button>
            <button
              type="button"
              disabled={ws.carregando || !ws.podeReativarVersao}
              title={
                !ws.podeReativarVersao
                  ? 'Disponível apenas quando conectado ao servidor (fora do modo mock ou offline).'
                  : undefined
              }
              onClick={() => {
                setEdicaoAtual(null);
                setModalReativarAberto(true);
              }}
              className="mapping-button"
            >
              Reativar versão
            </button>
            <button
              type="button"
              disabled={ws.carregando || ws.editorDesatualizado}
              title={
                ws.editorDesatualizado
                  ? 'Editor desatualizado em relação ao servidor. Recarregue a configuração ativa antes de salvar.'
                  : undefined
              }
              onClick={ws.salvarMapeamento}
              className="mapping-button mapping-button-primary"
            >
              Salvar mapeamento
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:gap-y-2">
          <div className="flex flex-wrap items-end gap-1 sm:items-center sm:gap-3">
            <label className="flex flex-col items-start gap-0.5 text-xs font-semibold text-slate-900 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2 sm:text-sm">
              Recurso FHIR:
              <select
                value={ws.recursoAtual}
                onChange={(e) => {
                  setEdicaoAtual(null);
                  ws.selecionarRecursoPreservandoRascunho(e.target.value as RecursoFhir);
                }}
                className="mapping-control max-w-full font-medium max-sm:min-h-9 max-sm:w-32 max-sm:px-1.5 max-sm:text-xs"
              >
                {RECURSOS_OFICIAIS_FHIR.map((rec) => (
                  <option key={rec} value={rec}>
                    {rec}
                  </option>
                ))}
              </select>
            </label>

            <div role="group" aria-label="Sentido da conversão" className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 sm:p-1">
              <button
                type="button"
                aria-pressed={ws.sentidoAtual === 'LEGADO_PARA_FHIR'}
                onClick={() => {
                  setEdicaoAtual(null);
                  ws.selecionarSentido('LEGADO_PARA_FHIR');
                }}
                className="rounded-md px-1.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-xs sm:px-2.5 sm:py-2 sm:text-sm"
              >
                Legado → FHIR
              </button>
              <button
                type="button"
                aria-pressed={ws.sentidoAtual === 'FHIR_PARA_LEGADO'}
                onClick={() => {
                  setEdicaoAtual(null);
                  ws.selecionarSentido('FHIR_PARA_LEGADO');
                }}
                className="rounded-md px-1.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-xs sm:px-2.5 sm:py-2 sm:text-sm"
              >
                FHIR → Legado
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 sm:gap-2">
            <span
              className={`rounded-md border px-2 py-1 text-xs font-medium sm:px-2.5 sm:text-[13px] ${
                ws.isDirty
                  ? 'bg-blue-50 border-blue-200 text-blue-800'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              {ws.isDirty ? 'Rascunho (alterações não salvas)' : 'Rascunho sincronizado'}
            </span>
            {ws.isDirty && (
              <button
                type="button"
                onClick={() => {
                  setEdicaoAtual(null);
                  ws.descartarRascunho();
                }}
                className="mapping-button mapping-button-ghost"
              >
                Descartar
              </button>
            )}
          </div>
        </div>
        {ws.editorDesatualizado && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 sm:text-sm"
          >
            <span>
              <strong>Editor desatualizado:</strong> a configuração ativa foi alterada no servidor. Recarregue antes de salvar ou ativar uma nova configuração.
            </span>
            <button
              type="button"
              disabled={ws.carregando}
              onClick={() => {
                setEdicaoAtual(null);
                void ws.recarregarConfiguracaoAtiva();
              }}
              className="mapping-button border-amber-400 bg-white text-amber-950 hover:bg-amber-100"
            >
              Recarregar do servidor
            </button>
          </div>
        )}
      </header>

      <nav ref={secoesRef} aria-label="Seções do mapeamento" className="flex flex-wrap gap-x-2 border-b border-slate-200 text-sm font-semibold sm:gap-x-4">
        {ABAS.map(([aba, titulo]) => (
          <button key={aba} id={`secao-${aba}`} type="button" aria-current={abaAtiva === aba ? 'true' : undefined}
            onClick={() => abrirAba(aba)}
            className="min-h-10 rounded-t-md border-b-2 border-transparent px-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 aria-[current=true]:border-blue-700 aria-[current=true]:text-blue-700">
            {titulo}
          </button>
        ))}
      </nav>

      {exibirResultado && (
        <ResultCard
          resultado={resultado}
          recursoAtual={ws.recursoAtual}
          sentidoAtual={ws.sentidoAtual}
          onFechar={ws.fecharResultado}
          onLocalizarErro={handleLocalizarErro}
        />
      )}

      {abaAtiva === 'CAMPOS' && (
        <MappingCanvas
          recurso={ws.recursoAtual}
          sentido={ws.sentidoAtual}
          camposLegado={ws.camposLegadoAtuais}
          camposFhir={FHIR_CATALOG[ws.recursoAtual].campos}
          regras={regrasAtuais}
          onAdicionarCampoLegado={ws.adicionarCampoLegado}
          onMoverCampoLegado={ws.moverCampoLegado}
          onAdicionarConstante={(caminhoDestino, obrigatorio) => setEdicaoAtual({
            recurso: ws.recursoAtual,
            sentido: ws.sentidoAtual,
            nova: true,
            regra: { tipoConversao: 'CONSTANTE', caminhoDestino, obrigatorio, parametroConversao: '' },
          })}
          onCriarConexao={(origem, destino, obrigatorio) =>
            ws.salvarRegraNoRascunho({
              regra: {
                tipoConversao: 'DIRETA',
                caminhoOrigem: origem,
                caminhoDestino: destino,
                parametroConversao: null,
                obrigatorio,
              },
              aplicarInversa: false,
            })
          }
          onSelecionarRegra={(r) =>
            setEdicaoAtual({
              recurso: ws.recursoAtual,
              sentido: ws.sentidoAtual,
              regra: r,
            })
          }
        />
      )}
      {abaAtiva === 'DOMINIOS' && (
        <DomainsTab config={ws.draftConfig} onSalvar={ws.salvarDominio} onExcluir={ws.excluirDominio} />
      )}
      {abaAtiva === 'GUIA' && <MappingGuideTab carregando={ws.carregando}
        onAbrirAba={(aba) => {
          abrirAba(aba);
          secoesRef.current?.querySelector<HTMLButtonElement>(`#secao-${aba}`)?.focus();
        }}
        onCarregarExemplo={() => {
          ws.carregarExemploObservation();
          abrirAba('CAMPOS');
          secoesRef.current?.querySelector<HTMLButtonElement>('#secao-CAMPOS')?.focus();
        }}
      />}
      {abaAtiva === 'PREVIA' && (
        <JsonPreviewTab
          config={ws.draftConfig}
          catalogoFhir={FHIR_CATALOG}
          desabilitarAtivacao={ws.carregando || ws.editorDesatualizado}
          onImportarEAtivar={ws.importarEAtivarConfiguracao}
          onCarregarNoRascunho={ws.carregarImportadaNoRascunho}
          onImportarErro={ws.registrarErroImportacao}
        />
      )}

      {regraEmEdicao && (
        <RuleDrawer
          key={`${ws.recursoAtual}:${ws.sentidoAtual}:${
            regraEmEdicao.tipoConversao === 'CONSTANTE'
              ? 'CONST'
              : regraEmEdicao.caminhoOrigem
          }->${regraEmEdicao.caminhoDestino}:${regraEmEdicao.tipoConversao}:${
            regraEmEdicao.parametroConversao ?? ''
          }:${regraEmEdicao.condicaoObrigatoriedade ?? ''}`}
          regra={regraEmEdicao}
          somenteConstante={novaRegra}
          recurso={ws.recursoAtual}
          sentido={ws.sentidoAtual}
          configRascunho={ws.draftConfig}
          tabelaAtual={tabelaDaRegra}
          onAplicar={(params) => {
            const res = ws.salvarRegraNoRascunho(params);
            if (res.ok) setEdicaoAtual(null);
            return res;
          }}
          onExcluirDominio={ws.excluirDominio}
          onRemover={novaRegra ? undefined : () => {
            ws.removerConexao(regraEmEdicao.caminhoDestino);
            setEdicaoAtual(null);
          }}
          onCancelar={() => setEdicaoAtual(null)}
        />
      )}

      <LoadJsonModal
        aberto={modalJsonAberto}
        recursoAtual={ws.recursoAtual}
        sentidoAtual={ws.sentidoAtual}
        onFechar={() => setModalJsonAberto(false)}
        onConcluirMoldeLegado={ws.registrarMoldeLegado}
        onConcluirExemploFhir={ws.registrarExemploFhirTeste}
      />
      <ReactivateVersionModal
        aberto={modalReativarAberto}
        carregando={ws.carregando}
        possuiAlteracoesNaoSalvas={ws.isDirty}
        onFechar={() => setModalReativarAberto(false)}
        onConfirmar={async (versao) => {
          setEdicaoAtual(null);
          await ws.reativarVersao(versao);
          setModalReativarAberto(false);
        }}
      />

      <UnsavedChangesDialog
        recursoDestino={ws.recursoPendenteTroca}
        onConfirmarDescarte={ws.confirmarTrocaDescartandoRascunho}
        onCancelar={ws.cancelarTrocaRecurso}
      />
        </>
      )}
    </AppShell>
  );
}

export default App;
