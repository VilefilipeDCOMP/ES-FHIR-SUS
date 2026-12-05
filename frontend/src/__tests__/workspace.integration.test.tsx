import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixtureMvp from '../../../fhirsus/src/main/resources/mapeamento-mvp-sintetico.json?raw';
import App from '../App';
import {
  MAPEAMENTO_OBSERVATION_GUIA, OBSERVATION_FHIR_GUIA, OBSERVATION_LEGADO_GUIA,
} from '../data/mappingGuideObservation';
import { MappingCanvas } from '../components/mapping/MappingCanvas';
import { CONFIG_INICIAL_SINTETICA, EXEMPLOS_SINTETICOS } from '../data/syntheticExamples';
import { FHIR_CATALOG } from '../data/fhirCatalog';
import { useMappingWorkspace } from '../hooks/useMappingWorkspace';
import { httpAuthApi, codificarBasicAuth, limparCredencialBasic, type AuthGateway } from '../services/authApi';
import { httpMappingApi } from '../services/httpMappingApi';
import { mappingGateway, SemConfigAtivaError } from '../services/mappingGateway';
import { criarMockMappingApi } from '../services/mockMappingApi';
import { MAPEAMENTO_BASICO_TESTE } from '../test/mapeamentoBasico';
import type { MapeamentoConfig } from '../types/domain';
import type { ResultadoOperacao } from '../types/ui';

function criarAuthHttpParaTeste(): AuthGateway {
  return {
    ...httpAuthApi,
    modoAutenticacaoAtivo: true,
  };
}

function carregarMapeamentoBasico() {
  vi.spyOn(mappingGateway, 'buscarConfiguracaoAtiva').mockResolvedValue(MAPEAMENTO_BASICO_TESTE);
}

beforeEach(() => {
  const gateway = criarMockMappingApi(CONFIG_INICIAL_SINTETICA);
  vi.spyOn(mappingGateway, 'buscarConfiguracaoAtiva').mockImplementation(gateway.buscarConfiguracaoAtiva);
  vi.spyOn(mappingGateway, 'salvarConfiguracao').mockImplementation(gateway.salvarConfiguracao);
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  limparCredencialBasic();
});

describe('Integração de Workspace (App.tsx)', () => {
  it('renderiza o Shell inicial com sistema-demo e aviso de dados sintéticos', async () => {
    render(<App />);

    expect(screen.getByText('FHIR SUS+')).toBeInTheDocument();
    expect(screen.getByText('sistema-demo')).toBeInTheDocument();
    expect(
      screen.getByText(/demo local, sem autenticação, dados sintéticos/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Mapeamento De-Para' })
    ).toBeInTheDocument();

    await screen.findByText(/8 conexões ativas/i);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver pendências' })).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('valida os campos marcados com asterisco sob demanda inclusive no recurso atual com toFHIR vazio', async () => {
    carregarMapeamentoBasico();
    const validarNoGateway = vi.spyOn(mappingGateway, 'validarConfiguracao');
    const salvarNoGateway = vi.spyOn(mappingGateway, 'salvarConfiguracao');
    render(<App />);
    await screen.findByText(/3 conexões ativas/i);

    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
    const camposFhir = within(screen.getByRole('group', { name: 'Campos FHIR' }));
    const camposMarcados = camposFhir.getAllByRole('button', { description: '* Campo obrigatório' });
    expect(camposMarcados.map((campo) => campo.getAttribute('title'))).toEqual([
      'resourceType', 'identifier[0].value', 'status', 'intent',
      'code.coding[0].code', 'code.text', 'subject.reference', 'subject.display',
    ]);
    expect(camposMarcados.every((campo) => campo.textContent?.includes('*'))).toBe(true);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(validarNoGateway).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    const validacaoInicial = within(await screen.findByRole('status'));
    expect(validacaoInicial.getByText('A validação encontrou pendências no mapeamento.')).toBeInTheDocument();
    expect(validacaoInicial.getByText('resourceType', { selector: 'code' })).toBeInTheDocument();
    expect(validacaoInicial.getAllByText(/campo obrigatório ainda não mapeado/i)).toHaveLength(6);
    expect(validarNoGateway).toHaveBeenCalledTimes(1);

    fireEvent.click(validacaoInicial.getByRole('button', { name: 'Fechar alerta' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    fireEvent.click(camposFhir.getByRole('button', { name: 'resourceType' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Valor constante' }), { target: { value: 'ServiceRequest' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar regra' }));

    fireEvent.click(screen.getByRole('button', { name: 'Salvar mapeamento' }));
    const resultadoSalvar = within(await screen.findByRole('status'));
    expect(resultadoSalvar.getByText('Mapeie os campos obrigatórios antes de salvar.')).toBeInTheDocument();
    expect(resultadoSalvar.getByText('subject.reference ou subject.display', { selector: 'code' })).toBeInTheDocument();
    expect(salvarNoGateway).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    const resultado = within(await screen.findByRole('status'));
    expect(resultado.getByText('A validação encontrou pendências no mapeamento.')).toBeInTheDocument();
    expect(resultado.getAllByText(/campo obrigatório ainda não mapeado na coluna Recurso FHIR R4/i)).toHaveLength(5);
    expect(resultado.getByText('status', { selector: 'code' })).toBeInTheDocument();
    expect(resultado.getByText('intent', { selector: 'code' })).toBeInTheDocument();
    expect(resultado.getByText('subject.reference ou subject.display', { selector: 'code' })).toBeInTheDocument();
    expect(resultado.queryByRole('button', { name: /Localizar no editor/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(camposFhir.queryByRole('button', { description: '* Campo obrigatório' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), { target: { value: 'Patient' } });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    const validacaoOutroContexto = within(await screen.findByRole('status'));
    expect(validacaoOutroContexto.getByText('A validação encontrou pendências no mapeamento.')).toBeInTheDocument();
    expect(validacaoOutroContexto.getByText('subject.reference ou subject.display', { selector: 'code' })).toBeInTheDocument();
    expect(
      validacaoOutroContexto.getAllByRole('button', { name: 'Localizar no editor (ServiceRequest · Legado → FHIR)' })
    ).toHaveLength(5);
  });

  it('bloqueia Validar quando outro recurso ou a aba FHIR -> Legado possui toFHIR incompleto e aceita toFHIR vazio', async () => {
    carregarMapeamentoBasico();
    render(<App />);
    await screen.findByText(/3 conexões ativas/i);

    // Aceita quando ServiceRequest tem toFHIR: [] e Observation tem toFHIR completo
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    expect(await screen.findByText(/Validação local \(mock\) concluída sem erros/i)).toBeInTheDocument();

    // Torna Observation.toFHIR incompleto removendo a regra obrigatória de status
    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), { target: { value: 'Observation' } });
    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
    fireEvent.click(screen.getByRole('button', { name: /Traduzir código por tabela.*status/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Remover conexão' }));

    // Seleciona outro recurso (Patient) em Legado -> FHIR e valida
    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), { target: { value: 'Patient' } });
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    const erroOutroRecurso = within(await screen.findByRole('status'));
    expect(erroOutroRecurso.getByText('A validação encontrou pendências no mapeamento.')).toBeInTheDocument();
    expect(erroOutroRecurso.getByText('status', { selector: 'code' })).toBeInTheDocument();
    expect(
      erroOutroRecurso.getByRole('button', { name: 'Localizar no editor (Observation · Legado → FHIR)' })
    ).toBeInTheDocument();

    // Muda para a aba FHIR -> Legado e valida novamente
    fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    const erroAbaLegado = within(await screen.findByRole('status'));
    expect(erroAbaLegado.getByText('A validação encontrou pendências no mapeamento.')).toBeInTheDocument();
    expect(erroAbaLegado.getByText('status', { selector: 'code' })).toBeInTheDocument();
    fireEvent.click(
      erroAbaLegado.getByRole('button', { name: 'Localizar no editor (Observation · Legado → FHIR)' })
    );
    expect(screen.getByRole('combobox', { name: /Recurso FHIR/ })).toHaveValue('Observation');
    expect(screen.getByRole('button', { name: 'Legado → FHIR' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('permite salvar em LEGADO_PARA_FHIR quando o recurso não possui regras toFHIR e bloqueia quando há regras incompletas', async () => {
    carregarMapeamentoBasico();
    const salvarNoGateway = vi.spyOn(mappingGateway, 'salvarConfiguracao');
    render(<App />);
    await screen.findByText(/3 conexões ativas/i);

    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
    expect(screen.getByRole('combobox', { name: /Recurso FHIR/ })).toHaveValue('ServiceRequest');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar mapeamento' }));
    const salvoServiceRequest = within(await screen.findByRole('status'));
    expect(salvoServiceRequest.getByText(/Configuração salva no armazenamento local/i)).toBeInTheDocument();
    expect(salvarNoGateway).toHaveBeenCalledTimes(1);
    fireEvent.click(salvoServiceRequest.getByRole('button', { name: 'Fechar alerta' }));

    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), { target: { value: 'Patient' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar mapeamento' }));
    const salvoPatient = within(await screen.findByRole('status'));
    expect(salvoPatient.getByText(/Configuração salva no armazenamento local/i)).toBeInTheDocument();
    expect(salvarNoGateway).toHaveBeenCalledTimes(2);
    fireEvent.click(salvoPatient.getByRole('button', { name: 'Fechar alerta' }));

    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), { target: { value: 'Observation' } });
    fireEvent.click(screen.getByRole('button', { name: /Traduzir código por tabela.*status/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Remover conexão' }));

    fireEvent.click(screen.getByRole('button', { name: 'Salvar mapeamento' }));
    const erroObservation = within(await screen.findByRole('status'));
    expect(erroObservation.getByText('Mapeie os campos obrigatórios antes de salvar.')).toBeInTheDocument();
    expect(erroObservation.getByText('status', { selector: 'code' })).toBeInTheDocument();
    expect(salvarNoGateway).toHaveBeenCalledTimes(2);
  });

  it('importa a fixture completa na Prévia do mapeamento sem pendências de cobertura FHIR', async () => {
    carregarMapeamentoBasico();
    const { container } = render(<App />);
    await screen.findByText(/3 conexões ativas/i);
    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Importar para rascunho' }));
    const arquivo = new File([fixtureMvp], 'mapeamento-mvp-sintetico.json', { type: 'application/json' });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [arquivo] } });

    const resultado = within(await screen.findByRole('status'));
    expect(resultado.getByText(/Configuração carregada no rascunho/)).toBeInTheDocument();
    expect(resultado.queryByText(/campo obrigatório ainda não mapeado na coluna Recurso FHIR R4/i)).not.toBeInTheDocument();
    expect(JSON.parse(screen.getByText(/"mapeamentos":/).textContent!)).toEqual(JSON.parse(fixtureMvp));

    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mapeamento de campos' }));
    const campos = within(screen.getByRole('group', { name: 'Campos FHIR' }));
    const marcado = campos.getByRole('button', { name: 'subject.reference', description: '* Campo obrigatório' });
    expect(marcado.parentElement).toHaveClass('border-emerald-300');
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    expect(await screen.findByText(/Validação local \(mock\) concluída sem erros/i)).toBeInTheDocument();
  });

  it('rejeita a ativação de um toFHIR incompleto e permite carregar o mesmo arquivo no rascunho', async () => {
    const salvarNoGateway = vi.spyOn(mappingGateway, 'salvarConfiguracao');
    const { container } = render(<App />);
    await screen.findByText(/8 conexões ativas/i);
    const incompleta = structuredClone(CONFIG_INICIAL_SINTETICA);
    const observation = incompleta.mapeamentos.find(({ recurso }) => recurso === 'Observation')!;
    observation.toFHIR.find(({ caminhoDestino }) => caminhoDestino === 'status')!.obrigatorio = false;
    const arquivo = new File([JSON.stringify(incompleta)], 'incompleta.json', { type: 'application/json' });
    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    const input = container.querySelector('input[type="file"]')!;
    fireEvent.click(screen.getByRole('button', { name: 'Importar e Ativar (UC-04)' }));
    fireEvent.change(input, { target: { files: [arquivo] } });
    expect(await screen.findByText(/Importação rejeitada/)).toBeInTheDocument();
    expect(screen.getByText(/Situação da observação:.*mapeado como opcional/)).toBeInTheDocument();
    expect(salvarNoGateway).not.toHaveBeenCalled();
    expect(JSON.parse(screen.getByText(/"mapeamentos":/).textContent!)).toEqual(CONFIG_INICIAL_SINTETICA);

    fireEvent.click(screen.getByRole('button', { name: 'Importar para rascunho' }));
    fireEvent.change(input, { target: { files: [arquivo] } });
    expect(await screen.findByText(/Configuração carregada no rascunho/)).toBeInTheDocument();
    expect(JSON.parse(screen.getByText(/"mapeamentos":/).textContent!)).toEqual(incompleta);
    expect(salvarNoGateway).not.toHaveBeenCalled();

    const completa = new File([fixtureMvp], 'completa.json', { type: 'application/json' });
    fireEvent.click(screen.getByRole('button', { name: 'Importar e Ativar (UC-04)' }));
    fireEvent.change(input, { target: { files: [completa] } });
    expect(await screen.findByText(/Configuração salva no armazenamento local/i)).toBeInTheDocument();
    expect(salvarNoGateway).toHaveBeenCalledExactlyOnceWith(CONFIG_INICIAL_SINTETICA);
  });

  it('mantém a navegação para o editor quando o erro está em outro recurso ou sentido', async () => {
    vi.spyOn(mappingGateway, 'validarConfiguracao').mockResolvedValue({
      acao: 'VALIDAR',
      sucesso: false,
      timestamp: new Date().toISOString(),
      mensagemResumo: 'Configuração rejeitada pelo validador do servidor.',
      erros: [{
        local: 'status',
        motivo: 'Regra inválida.',
        severidade: 'ERRO',
        alvo: { recurso: 'Observation', sentido: 'LEGADO_PARA_FHIR' },
      }],
      avisos: [],
    });
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Localizar no editor (Observation · Legado → FHIR)' }));
    expect(screen.getByRole('combobox', { name: /Recurso FHIR/ })).toHaveValue('Observation');
    expect(screen.getByRole('button', { name: 'Legado → FHIR' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('mantém o erro de comunicação inicial visível até o usuário fechar o alerta', async () => {
    vi.spyOn(mappingGateway, 'buscarConfiguracaoAtiva').mockRejectedValue(new Error('HTTP 503'));
    render(<App />);

    const alerta = await screen.findByRole('status');
    expect(within(alerta).getByText(/modo offline/i)).toBeInTheDocument();
    fireEvent.click(within(alerta).getByRole('button', { name: 'Fechar alerta' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('Cenário 1: abre o MVP e alterna entre sentidos exibindo apenas as regras da aba', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));
    expect(screen.getByText(/6 conexões ativas/i)).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Campos legados' }))
      .getByRole('button', { name: 'numeroPedido' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Legado → FHIR/i }));
    expect(screen.getByText(/8 conexões ativas/i)).toBeInTheDocument();

    const selectRecurso = screen.getByRole('combobox');
    fireEvent.change(selectRecurso, { target: { value: 'Observation' } });
    expect(screen.getByText(/6 conexões ativas/i)).toBeInTheDocument();
    expect(screen.getAllByText(/valueQuantity\.value/i).length).toBeGreaterThanOrEqual(1);
  });

  it('permite alternar abas entre Mapeamento de campos e Prévia do mapeamento', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    const abaPrevia = screen.getByRole('button', { name: 'Prévia do mapeamento' });
    fireEvent.click(abaPrevia);

    expect(screen.getByText('Prévia do MapeamentoConfig')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Importar e Ativar (UC-04)' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Importar para rascunho' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Baixar JSON' })).toBeEnabled();

    const abaCampos = screen.getByRole('button', { name: /Mapeamento de campos/i });
    fireEvent.click(abaCampos);

    expect(screen.getByText('JSON Legado')).toBeInTheDocument();
    expect(screen.getByText('Recurso FHIR R4')).toBeInTheDocument();
  });

  it('recolhe as regras por clique e teclado e atualiza o contador durante a troca de sentido', async () => {
    const usuario = userEvent.setup();
    render(<App />);
    await screen.findByText('8 regras');
    await usuario.click(screen.getByRole('button', { name: 'FHIR → Legado' }));

    const controle = screen.getByRole('button', { name: /^Regras configuradas em ServiceRequest\.toLegado/i });
    const conteudo = document.getElementById(controle.getAttribute('aria-controls')!)!;
    expect(controle).toHaveAttribute('aria-expanded', 'true');
    expect(within(conteudo).getAllByRole('button')).toHaveLength(6);

    await usuario.click(controle);
    expect(controle).toHaveAttribute('aria-expanded', 'false');
    expect(controle).toHaveTextContent('6 regras');
    expect(controle).toHaveTextContent('Expandir');
    expect(conteudo).not.toBeVisible();
    expect(within(conteudo).queryByRole('button')).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
    expect(controle).toHaveTextContent('ServiceRequest.toFHIR');
    expect(controle).toHaveTextContent('8 regras');
    expect(controle).toHaveAttribute('aria-expanded', 'false');
    await usuario.click(screen.getByRole('button', { name: 'FHIR → Legado' }));
    expect(controle).toHaveTextContent('6 regras');

    controle.focus();
    await usuario.keyboard('{Enter}');
    expect(controle).toHaveAttribute('aria-expanded', 'true');
    expect(controle).toHaveTextContent('Recolher');

    await usuario.keyboard(' ');
    expect(controle).toHaveAttribute('aria-expanded', 'false');
    await usuario.keyboard(' ');
    expect(controle).toHaveAttribute('aria-expanded', 'true');

    await usuario.click(within(conteudo).getByRole('button', { name: /Copiar valor.*intencaoPedido/i }));
    expect(screen.getByRole('complementary', { name: 'Regras de transformação' })).toBeVisible();
  });

  it('abre o modal de carregar JSON e permite selecionar exemplo', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    await waitFor(() => {
      expect(screen.getByText(/8 conexões ativas/i)).toBeInTheDocument();
    });

    const botaoCarregar = screen.getByRole('button', { name: /Carregar JSON/i });
    fireEvent.click(botaoCarregar);

    expect(screen.getByText(/Carregar JSON de origem \(UC-02\)/i)).toBeInTheDocument();

    const botaoUsarExemplo = screen.getByRole('button', { name: /Usar exemplo/i });
    fireEvent.click(botaoUsarExemplo);

    expect(screen.getByText(/JSON válido: \d+ campos simples detectados/i)).toBeInTheDocument();
  });

  it('reinicia o estado do RuleDrawer ao selecionar outra conexão e fecha ao trocar contexto', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/8 conexões ativas/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));

    // Clica na regra DIRETA ($.intent -> intencaoPedido)
    fireEvent.click(screen.getByRole('button', { name: /Copiar valor.*intencaoPedido/i }));
    expect(screen.getByRole('radio', { name: 'Copiar valor' })).toBeChecked();

    // Com o drawer ainda aberto, clica na regra DOMINIO ($.code.coding[0].code -> codigoExame)
    fireEvent.click(screen.getByRole('button', { name: /Traduzir código por tabela.*codigoExame/i }));
    expect(screen.getByRole('radio', { name: 'Traduzir código por tabela' })).toBeChecked();

    // Com o drawer ainda aberto, clica na regra CONSTANTE ("CLINICA_DEMO" -> origem)
    fireEvent.click(screen.getByRole('button', { name: /CLINICA_DEMO/i }));
    expect(screen.getByRole('radio', { name: 'Preencher valor fixo' })).toBeChecked();
    expect(screen.queryByLabelText(/Caminho de origem/i)).not.toBeInTheDocument();

    // Alterna o sentido com o drawer aberto: o drawer deve fechar para não vazar contexto
    fireEvent.click(screen.getByRole('button', { name: /Legado → FHIR/i }));
    expect(screen.queryByLabelText(/Regras de transformação/i)).not.toBeInTheDocument();
  });

  it('adiciona e reordena campos legados e cria uma constante pelo destino', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);
    fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));

    const adicionar = (caminho: string) => {
      fireEvent.click(screen.getByRole('button', { name: '+ Campo legado' }));
      fireEvent.change(screen.getByLabelText('Caminho do campo legado'), { target: { value: caminho } });
      fireEvent.click(screen.getByRole('button', { name: 'Adicionar campo' }));
    };
    adicionar('dados[*]');
    expect(screen.getByRole('alert')).toHaveTextContent(/sintaxe de caminho/i);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    adicionar('laboratorio.codigo');
    adicionar('laboratorio.setor');
    expect(screen.getByRole('button', { name: 'Subir laboratorio.codigo na coluna Legado' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Subir laboratorio.setor na coluna Legado' }));
    expect(screen.getByRole('button', { name: 'Descer laboratorio.codigo na coluna Legado' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Carregar JSON' }));
    fireEvent.click(screen.getByRole('button', { name: /^JSON Legado/ }));
    fireEvent.click(screen.getByRole('button', { name: /Usar exemplo/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Avançar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Carregar campos legados' }));
    expect(screen.getByRole('button', { name: 'Subir numeroPedido na coluna Legado' })).toBeDisabled();
    const controles = within(screen.getByRole('group', { name: 'Campos legados' }))
      .getAllByRole('button', { name: /^Subir laboratorio\./ });
    expect(controles.map((botao) => botao.getAttribute('aria-label'))).toEqual([
      'Subir laboratorio.setor na coluna Legado',
      'Subir laboratorio.codigo na coluna Legado',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar constante em laboratorio.codigo' }));
    expect(screen.queryByLabelText(/Caminho de origem/i)).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Valor constante' }), { target: { value: '001' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar regra' }));
    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    expect(screen.getByText(/"caminhoDestino": "laboratorio.codigo"/)).toHaveTextContent(
      /"caminhoDestino": "laboratorio\.codigo",\s*"tipoConversao": "CONSTANTE",\s*"parametroConversao": "001"/
    );
  });

  it('permite abrir uma constante pelo campo FHIR mantendo a ordem do catálogo', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);
    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));

    const camposFhir = within(screen.getByRole('group', { name: 'Campos FHIR' }));
    expect(camposFhir.getAllByRole('button')[0]).toHaveTextContent('resourceType');
    expect(camposFhir.queryByRole('button', { name: /^Subir |^Descer / })).not.toBeInTheDocument();
    fireEvent.click(camposFhir.getByRole('button', { name: 'resourceType' }));
    const editor = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
    expect(editor.getByRole('textbox', { name: 'Caminho de destino' })).toHaveValue('resourceType');
    expect(editor.queryByLabelText(/Caminho de origem/i)).not.toBeInTheDocument();
  });

  it('lista os oito recursos do MVP e carrega um exemplo correspondente ao recurso selecionado', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    const recursos = screen.getByRole('combobox', { name: /Recurso FHIR/ });
    expect(within(recursos).getAllByRole('option').map((opcao) => opcao.textContent)).toEqual([
      'ServiceRequest', 'Patient', 'Practitioner', 'PractitionerRole',
      'Organization', 'DiagnosticReport', 'Observation', 'Specimen',
    ]);
    fireEvent.change(recursos, { target: { value: 'PractitionerRole' } });
    fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));
    const camposFhir = within(screen.getByRole('group', { name: 'Campos FHIR' }));
    expect(camposFhir.getByRole('button', { name: '$.code[0].coding[0].code' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Carregar JSON' }));
    fireEvent.click(screen.getByRole('button', { name: 'Usar exemplo (FHIR PractitionerRole)' }));
    const exemplo = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Conteúdo JSON' });
    expect(JSON.parse(exemplo.value)).toEqual(EXEMPLOS_SINTETICOS.PractitionerRole.fhir);
    fireEvent.click(screen.getByRole('button', { name: /^JSON Legado/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Usar exemplo (Legado)' }));
    expect(JSON.parse(exemplo.value)).toEqual(EXEMPLOS_SINTETICOS.PractitionerRole.legado);
  });

  it.each(['LEGADO_PARA_FHIR', 'FHIR_PARA_LEGADO'] as const)(
    'alinha a seta ao nome do campo e oculta a conexão ao rolar [%s]', (sentido) => {
    render(<MappingCanvas recurso="Patient" sentido={sentido}
      camposLegado={[{ caminho: 'nome', tipo: 'string', valorExemplo: 'Ana' }]}
      camposFhir={[{ caminho: 'name[0].text', tipo: 'string', descricao: 'Nome' }]}
      regras={[{
        caminhoOrigem: sentido === 'LEGADO_PARA_FHIR' ? '$.nome' : '$.name[0].text',
        caminhoDestino: sentido === 'LEGADO_PARA_FHIR' ? 'name[0].text' : 'nome',
        tipoConversao: 'DIRETA', parametroConversao: null, obrigatorio: false,
      }]}
      onCriarConexao={vi.fn()} onSelecionarRegra={vi.fn()} onAdicionarConstante={vi.fn()}
      onAdicionarCampoLegado={() => ({ ok: true })} onMoverCampoLegado={vi.fn()} />);

    const legado = screen.getByRole('group', { name: 'Campos legados' });
    const fhir = screen.getByRole('group', { name: 'Campos FHIR' });
    const setas = screen.getByTestId('conexoes-mapeamento');
    const campoLegado = within(legado).getByRole('button', { name: /^(\$\.)?nome\b/i }).firstElementChild!;
    const campoFhir = within(fhir).getByRole('button', { name: /name\[0\]\.text/ }).firstElementChild!;
    const medir = (elemento: Element, x: number, largura: number) =>
      vi.spyOn(elemento, 'getBoundingClientRect').mockReturnValue(new DOMRect(x, 100, largura, 200));

    const fhirNoDestino = sentido === 'LEGADO_PARA_FHIR';
    expect(fhirNoDestino ? legado : fhir).toHaveClass('col-start-1');
    expect(fhirNoDestino ? fhir : legado).toHaveClass('col-start-3');
    medir(legado, fhirNoDestino ? 0 : 240, 180);
    medir(setas.parentElement!, 180, 60);
    medir(fhir, fhirNoDestino ? 240 : 0, 180);
    const posicaoLegado = medir(campoLegado, 0, 180);
    posicaoLegado.mockReturnValue(new DOMRect(0, 110, 180, 30));
    medir(campoFhir, 240, 180).mockReturnValue(new DOMRect(240, 130, 180, 30));
    fireEvent.scroll(legado);
    expect(setas.querySelector('path[marker-end]')).toHaveAttribute('d',
      sentido === 'LEGADO_PARA_FHIR'
        ? 'M 3 25 C 30 25, 30 45, 57 45'
        : 'M 3 45 C 30 45, 30 25, 57 25');

    posicaoLegado.mockReturnValue(new DOMRect(0, 60, 180, 30));
    fireEvent.scroll(legado);
    expect(setas.querySelector('path[marker-end]')).not.toBeInTheDocument();

    posicaoLegado.mockReturnValue(new DOMRect(0, 110, 180, 30));
    fireEvent.scroll(legado);
    expect(setas.querySelector('path[marker-end]')).toBeInTheDocument();
  });

  it('exibe a obrigação no catálogo FHIR somente quando ele é o destino', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);
    fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));

    const camposFhir = within(screen.getByRole('group', { name: 'Campos FHIR' }));
    const origem = camposFhir.getByRole('button', { name: '$.status', pressed: false });
    expect(origem).not.toHaveTextContent('*');
    expect(origem).not.toHaveAccessibleDescription(/campo obrigatório/i);
    expect(camposFhir.queryByText('code', { exact: true })).not.toBeInTheDocument();
    expect(camposFhir.queryByText(/situação do pedido/i)).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Buscar campo FHIR' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
    const destino = camposFhir.getByRole('button', { name: 'status' });
    expect(destino).toHaveTextContent('*');
    expect(destino).toHaveAccessibleDescription(/campo obrigatório/i);
  });

  it.each([
    { recurso: 'ServiceRequest', lista: 'toLegado', primeiro: 'numeroPedido', segundo: 'codigoExame' },
    { recurso: 'Observation', lista: 'toFHIR', primeiro: 'codigoExame', segundo: 'situacao' },
  ] as const)('preserva a ordem de $lista ao salvar e reabrir', async ({ recurso, lista, primeiro, segundo }) => {
    vi.spyOn(mappingGateway, 'buscarConfiguracaoAtiva').mockImplementation(
      () => criarMockMappingApi(CONFIG_INICIAL_SINTETICA).buscarConfiguracaoAtiva()
    );
    const salvar = vi.spyOn(mappingGateway, 'salvarConfiguracao');
    const { unmount } = render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    const selecionarContexto = () => {
      if (lista === 'toFHIR') {
        fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), { target: { value: recurso } });
        fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
      } else {
        fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));
      }
    };
    selecionarContexto();
    const obterOrdemNaTela = () => within(screen.getByRole('group', { name: 'Campos legados' }))
      .getAllByRole('button', { name: /^Subir / })
      .map((botao) => botao.getAttribute('aria-label')!.slice('Subir '.length, -' na coluna Legado'.length));
    const ordemInicial = obterOrdemNaTela();
    fireEvent.click(screen.getByRole('button', { name: `Subir ${segundo} na coluna Legado` }));
    const ordemEsperada = [segundo, primeiro, ...ordemInicial.slice(2)];
    expect(obterOrdemNaTela()).toEqual(ordemEsperada);
    expect(screen.getByText(/alterações não salvas/i)).toBeInTheDocument();

    const caminhosSalvos = (config: MapeamentoConfig) => config.mapeamentos
      .find((item) => item.recurso === recurso)![lista].flatMap((regra) =>
        lista === 'toLegado' ? [regra.caminhoDestino]
          : regra.caminhoOrigem ? [regra.caminhoOrigem.slice(2)] : []
      );
    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    const previa = screen.getByText(/"mapeamentos":/);
    expect(caminhosSalvos(JSON.parse(previa.textContent!))).toEqual(ordemEsperada);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar mapeamento' }));
    await screen.findByText(/Configuração salva no armazenamento local/i);
    const enviada = salvar.mock.calls[0]![0];
    expect(caminhosSalvos(enviada)).toEqual(ordemEsperada);
    const oposta = lista === 'toLegado' ? 'toFHIR' : 'toLegado';
    expect(enviada.mapeamentos.find((item) => item.recurso === recurso)![oposta])
      .toEqual(CONFIG_INICIAL_SINTETICA.mapeamentos.find((item) => item.recurso === recurso)![oposta]);

    unmount();
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);
    selecionarContexto();
    expect(obterOrdemNaTela()).toEqual(ordemEsperada);
  });

  it('move um campo em relação ao próximo resultado visível da busca', async () => {
    const config = structuredClone(MAPEAMENTO_BASICO_TESTE);
    const pedido = config.mapeamentos.find((item) => item.recurso === 'ServiceRequest')!;
    pedido.toLegado[0]!.caminhoDestino = 'pedido.numero';
    pedido.toLegado[2]!.caminhoDestino = 'pedido.origem';
    vi.spyOn(mappingGateway, 'buscarConfiguracaoAtiva').mockResolvedValue(config);
    render(<App />);
    await screen.findByText(/3 conexões ativas/i);

    const busca = screen.getByRole('searchbox', { name: 'Buscar campo legado' });
    fireEvent.change(busca, { target: { value: 'pedido.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Subir pedido.origem na coluna Legado' }));
    expect(screen.getByRole('button', { name: 'Subir pedido.origem na coluna Legado' })).toBeDisabled();

    fireEvent.change(busca, { target: { value: '' } });
    const campos = within(screen.getByRole('group', { name: 'Campos legados' }));
    expect(campos.getAllByRole('button', { name: /^Subir / }).map((botao) => botao.getAttribute('aria-label')))
      .toEqual([
        'Subir pedido.origem na coluna Legado',
        'Subir codigoExame na coluna Legado',
        'Subir pedido.numero na coluna Legado',
      ]);
  });

  it('carrega o exercício do guia, preserva outros recursos e testa nos dois sentidos', async () => {
    const inicial = structuredClone(CONFIG_INICIAL_SINTETICA);
    const dominioExistente = inicial.dominios.find((dominio) => dominio.nome === 'codigos_exames')!;
    dominioExistente.equivalencia.LOCAL = '9999';
    vi.spyOn(mappingGateway, 'buscarConfiguracaoAtiva').mockResolvedValue(inicial);
    const salvar = vi.spyOn(mappingGateway, 'salvarConfiguracao')
      .mockImplementation(criarMockMappingApi(inicial).salvarConfiguracao);
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    fireEvent.click(screen.getByRole('button', { name: 'Guia do mapeamento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Campos' }));
    expect(screen.getByRole('button', { name: 'Mapeamento de campos' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Guia do mapeamento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Domínios' }));
    expect(screen.getByRole('button', { name: 'Domínios' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Guia do mapeamento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Prévia do mapeamento' }));
    expect(JSON.parse(screen.getByText(/"mapeamentos":/).textContent!)).toEqual(inicial);
    expect(screen.getByRole('button', { name: 'Prévia do mapeamento' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Guia do mapeamento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Carregar exemplo de Observation no rascunho' }));
    expect(screen.getByRole('combobox', { name: /Recurso FHIR/ })).toHaveValue('Observation');
    expect(screen.getByRole('button', { name: 'Mapeamento de campos' })).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    await screen.findByText(/Validação local \(mock\) concluída sem erros/i);

    const testarComSaida = async (esperada: object) => {
      fireEvent.click(screen.getByRole('button', { name: 'Testar' }));
      const saida = await screen.findByText('Ver saída convertida do teste');
      expect(JSON.parse(saida.parentElement!.querySelector('pre')!.textContent!)).toEqual(esperada);
    };
    await testarComSaida(OBSERVATION_FHIR_GUIA);
    fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));
    await testarComSaida(OBSERVATION_LEGADO_GUIA);

    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    const rascunho: MapeamentoConfig = JSON.parse(screen.getByText(/"mapeamentos":/).textContent!);
    expect(rascunho.mapeamentos.find((m) => m.recurso === 'ServiceRequest')).toEqual(inicial.mapeamentos[0]);
    expect(rascunho.dominios).toContainEqual(dominioExistente);
    expect(rascunho.mapeamentos.find((m) => m.recurso === 'Observation')?.toFHIR)
      .toContainEqual(expect.objectContaining({ caminhoOrigem: '$.codigoExame', parametroConversao: 'codigos_exames_guia' }));
    expect(salvar).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar mapeamento' }));
    await screen.findByText(/Configuração salva no armazenamento local/i);
    expect(salvar).toHaveBeenCalledWith(rascunho);
  });

  it('converte o resultado retificado, omite a unidade opcional e rejeita resultado ausente', async () => {
    const { codigoExame, situacao, resultado, unidade } = OBSERVATION_LEGADO_GUIA;
    const semUnidade = { codigoExame, situacao, resultado };
    const semResultado = { codigoExame, situacao, unidade };
    const executar = (exemploJson: Record<string, unknown>) =>
      criarMockMappingApi(MAPEAMENTO_OBSERVATION_GUIA).testarConversao({
        config: MAPEAMENTO_OBSERVATION_GUIA, recurso: 'Observation', sentido: 'LEGADO_PARA_FHIR', exemploJson,
      });

    const retificado = await executar({ ...OBSERVATION_LEGADO_GUIA, situacao: 'RETIFICADO', resultado: 94.2 });
    const semUnidadeConvertido = await executar(semUnidade);
    const semResultadoConvertido = await executar(semResultado);

    expect(retificado.sucesso).toBe(true);
    expect(retificado.payloadSaida).toMatchObject({ status: 'corrected', valueQuantity: { value: 94.2 } });
    expect(semUnidadeConvertido.sucesso).toBe(true);
    expect(semUnidadeConvertido.payloadSaida?.valueQuantity).toEqual({ value: 92.4 });
    expect(semResultadoConvertido.sucesso).toBe(false);
    expect(semResultadoConvertido.erros[0]).toMatchObject({
      alvo: { caminhoDestino: 'valueQuantity.value' },
      motivo: expect.stringContaining('CAMPO_OBRIGATORIO'),
    });
  });

  it('organiza o guia em cinco seções e copia apenas blocos com feedback', async () => {
    const clipboard = vi.fn().mockResolvedValue(undefined);
    const propriedade = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: clipboard } });
    try {
      render(<App />);
      await screen.findByText(/8 conexões ativas/i);
      fireEvent.click(screen.getByRole('button', { name: 'Guia do mapeamento' }));
      const links = screen.getByRole('navigation', { name: 'Nesta página' });
      expect(within(links).getAllByRole('link').map((link) => link.textContent)).toEqual([
        'Visão geral e passo a passo', 'Caminhos e obrigatoriedade', 'Regras básicas',
        'Regras avançadas', 'Exemplo de Observation',
      ]);
      const guia = within(screen.getByRole('region', { name: 'Como configurar um mapeamento' }));
      expect(guia.queryByText(/Assistente externo|Pedir ajuda a um assistente de IA/i)).not.toBeInTheDocument();
      fireEvent.click(within(links).getByRole('link', { name: 'Caminhos e obrigatoriedade' }));
      expect(screen.getByRole('heading', { name: 'Caminhos e obrigatoriedade' })).toHaveFocus();
      expect(within(links).getByRole('link', { name: 'Caminhos e obrigatoriedade' })).toHaveAttribute('aria-current', 'location');

      for (const tabela of guia.getAllByRole('table')) {
        expect(within(tabela).queryByRole('button', { name: /^Copiar/ })).not.toBeInTheDocument();
      }
      expect(guia.queryByRole('button', { name: 'Copiar $.identifier[0].value' })).not.toBeInTheDocument();
      expect(
        guia.queryByText(
          /YAML|motor Java|Ida e volta na simulação do editor|_inverso|Aplicar inversa automaticamente|Resumo:/i
        )
      ).not.toBeInTheDocument();
      expect(guia.queryByRole('columnheader', { name: 'Como configurar' })).not.toBeInTheDocument();
      expect(guia.getByRole('columnheader', { name: 'Quando usar' })).toBeInTheDocument();

      const botaoTransformacao = guia.getByRole('button', { name: /^Transformações nativas/i });
      expect(botaoTransformacao).toHaveAttribute('aria-expanded', 'true');
      const catalogo = within(
        document.getElementById(botaoTransformacao.getAttribute('aria-controls')!)!
      );
      expect(catalogo.getAllByRole('heading', { level: 5 }).map((titulo) => titulo.textContent)).toEqual([
        'Limpar identificadores',
        'Converter texto em número',
        'Converter datas, horas e fusos',
      ]);
      expect(catalogo.getByText('"0010249"')).toBeVisible();
      expect(catalogo.getByText('92.4')).toBeVisible();
      expect(catalogo.getByText('formatar_data(dd/MM/uuuu, uuuu-MM-dd)')).toBeVisible();
      expect(catalogo.getByText('"20260114 233000"')).toBeVisible();
      expect(
        catalogo.getByText(
          'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=America/Fortaleza, zonaDestino=UTC)'
        )
      ).toBeVisible();
      expect(catalogo.queryByText(/data_para_iso|iso_para_data|exige uma versão do motor compatível/i)).not.toBeInTheDocument();

      fireEvent.click(botaoTransformacao);
      expect(botaoTransformacao).toHaveAttribute('aria-expanded', 'false');

      const botaoJsonata = guia.getByRole('button', { name: /^Fórmulas com JSONata/i });
      expect(botaoJsonata).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(botaoJsonata);
      expect(botaoJsonata).toHaveAttribute('aria-expanded', 'true');
      const painelJsonata = within(
        document.getElementById(botaoJsonata.getAttribute('aria-controls')!)!
      );
      expect(painelJsonata.getByText(/2\.048 caracteres/i)).toBeVisible();
      expect(guia.getByRole('link', { name: /Experimentar no Try JSONata/i })).toHaveAttribute('target', '_blank');
      expect(guia.getByRole('link', { name: /Documentação oficial do JSONata/i })).toHaveAttribute('rel', 'noopener noreferrer');

      const botaoCondicao = guia.getByRole('button', { name: /^Obrigatoriedade condicional/i });
      expect(botaoCondicao).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(guia.getByRole('button', { name: 'Expandir todos' }));
      expect(botaoCondicao).toHaveAttribute('aria-expanded', 'true');
      expect(guia.getByRole('button', { name: 'Recolher todos' })).toBeInTheDocument();

      for (const codigo of [
        'CAMPO_OBRIGATORIO',
        'CODIGO_SEM_EQUIVALENCIA',
        'VALOR_INVALIDO',
        'CONFIGURACAO_INVALIDA',
        'DESTINO_CONFLITANTE',
      ]) {
        expect(guia.getAllByText(codigo).length).toBeGreaterThan(0);
      }

      fireEvent.click(
        guia.getByRole('button', {
          name: /copiar expressão · exemplo 1 · combinar valor e unidade usando \$valor e \$raiz/i,
        })
      );
      expect(clipboard).toHaveBeenLastCalledWith("$string($valor) & ' ' & $raiz.valueQuantity.unit");
      fireEvent.click(guia.getByRole('button', { name: 'Copiar mapeamentoconfig de observation' }));
      expect(JSON.parse(clipboard.mock.lastCall![0]).mapeamentos[0].recurso).toBe('Observation');
      await waitFor(() => expect(guia.getAllByText('Copiado!')).toHaveLength(2));
      await waitFor(() => expect(guia.queryByText('Copiado!')).not.toBeInTheDocument(), { timeout: 3500 });
    } finally {
      if (propriedade) Object.defineProperty(navigator, 'clipboard', propriedade);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('desabilita inversa quando origem é $ no RuleDrawer', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    fireEvent.click(screen.getByRole('button', { name: /Copiar valor.*numeroPedido/i }));
    const drawer = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
    expect(drawer.queryByText('Planejado')).not.toBeInTheDocument();

    const inversa = drawer.getByRole('checkbox', { name: /Aplicar inversa automaticamente/i });
    expect(inversa).toBeEnabled();
    fireEvent.click(inversa);
    expect(inversa).toBeChecked();

    fireEvent.change(drawer.getByLabelText('Caminho de origem'), { target: { value: '$' } });
    expect(inversa).toBeDisabled();
    expect(inversa).not.toBeChecked();
  });

  it('gerencia domínios no rascunho, preserva as referências e exibe o guia', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);
    fireEvent.click(screen.getByRole('button', { name: 'Domínios' }));
    expect(screen.getByRole('table')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar domínio' }), { target: { value: 'status_resultado' } });
    expect(screen.queryByRole('button', { name: /^codigos_exames/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^status_resultado/ })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar domínio' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^codigos_exames/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir domínio' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/referenciado/i);
    fireEvent.change(screen.getByLabelText('Nome do domínio'), { target: { value: 'exames_atualizados' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar domínio' }));

    fireEvent.click(screen.getByRole('button', { name: 'Novo domínio' }));
    fireEvent.change(screen.getByLabelText('Nome do domínio'), { target: { value: 'amostras' } });
    fireEvent.change(screen.getByLabelText('Código de origem 1'), { target: { value: 'URINA' } });
    fireEvent.change(screen.getByLabelText('Código de destino 1'), { target: { value: 'UR' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar domínio' }));
    expect(screen.getByRole('button', { name: /^amostras/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    expect(screen.getByText(/"parametroConversao": "exames_atualizados"/)).toHaveTextContent(/"URINA": "UR"/);

    fireEvent.click(screen.getByRole('button', { name: 'Domínios' }));
    fireEvent.click(screen.getByRole('button', { name: /^amostras/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir domínio' }));
    expect(screen.queryByRole('button', { name: /^amostras/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Guia do mapeamento' }));
    expect(screen.getByRole('heading', { name: 'Como configurar um mapeamento' })).toBeInTheDocument();
  });

  it('exibe selo de Prévia local ou Motor real no Testar, preserva a versão ativa e trata falha de rede', async () => {
    const salvar = vi.spyOn(mappingGateway, 'salvarConfiguracao');
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    fireEvent.click(screen.getByRole('button', { name: 'Guia do mapeamento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Carregar exemplo de Observation no rascunho' }));
    expect(screen.getByText('Rascunho (alterações não salvas)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Testar' }));
    const cardPrevia = within(await screen.findByRole('status'));
    expect(cardPrevia.getByText('Prévia local')).toBeInTheDocument();
    expect(cardPrevia.getByText('Ver saída convertida do teste')).toBeInTheDocument();
    expect(salvar).not.toHaveBeenCalled();
    expect(screen.getByText('Rascunho (alterações não salvas)')).toBeInTheDocument();

    vi.spyOn(mappingGateway, 'testarConversao').mockResolvedValueOnce({
      acao: 'TESTAR',
      sucesso: true,
      timestamp: new Date().toISOString(),
      mensagemResumo: 'Teste de conversão concluído com sucesso pelo motor.',
      erros: [],
      avisos: [],
      payloadSaida: OBSERVATION_FHIR_GUIA,
      origem: 'MOTOR',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Testar' }));
    const cardMotor = within(await screen.findByRole('status'));
    expect(await cardMotor.findByText('Motor real')).toBeInTheDocument();
    expect(salvar).not.toHaveBeenCalled();

    vi.spyOn(mappingGateway, 'testarConversao').mockRejectedValueOnce(new Error('NetworkError'));
    fireEvent.click(screen.getByRole('button', { name: 'Testar' }));
    const cardErro = within(await screen.findByRole('status'));
    expect(await cardErro.findByText('Falha ao executar teste de conversão.')).toBeInTheDocument();
    expect(cardErro.getByText('Servidor indisponível ou erro de rede.')).toBeInTheDocument();
    expect(salvar).not.toHaveBeenCalled();
    expect(screen.getByText('Rascunho (alterações não salvas)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.getByText('Rascunho sincronizado')).toBeInTheDocument();
  });

  it('confere pela interface resultado igual à conversão de referência da CONV-04, abre regra em FALHA_CONVERSAO e preserva a versão ativa', async () => {
    const practitionerRef = EXEMPLOS_SINTETICOS.Practitioner;
    const configAtivaInicial = structuredClone(CONFIG_INICIAL_SINTETICA);
    const origem = configAtivaInicial.mapeamentos[0]!.toLegado.find((regra) => regra.caminhoDestino === 'origem')!;
    origem.parametroConversao = 'CLINICA_ATIVA';
    vi.spyOn(mappingGateway, 'buscarConfiguracaoAtiva').mockResolvedValue(configAtivaInicial);
    const salvar = vi.spyOn(mappingGateway, 'salvarConfiguracao');
    vi.spyOn(mappingGateway, 'testarConversao').mockImplementation((params) =>
      httpMappingApi.testarConversao(params)
    );

    const { container } = render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    // Importa o MVP no rascunho e mantém a variante ativa até o descarte.
    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Importar para rascunho' }));
    const arquivoMvp = new File([fixtureMvp], 'mapeamento-mvp-sintetico.json', {
      type: 'application/json',
    });
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [arquivoMvp] },
    });
    await screen.findByText(/Configuração carregada no rascunho/);
    expect(screen.getByText('Rascunho (alterações não salvas)')).toBeInTheDocument();

    // Seleciona Practitioner em Legado -> FHIR (que usa TRANSFORMACAO apenas_numeros)
    fireEvent.click(screen.getByRole('button', { name: 'Mapeamento de campos' }));
    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), {
      target: { value: 'Practitioner' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));

    // Carrega o payload sintético de referência pelo modal Carregar JSON
    fireEvent.click(screen.getByRole('button', { name: 'Carregar JSON' }));
    fireEvent.click(screen.getByRole('button', { name: 'Colar JSON' }));
    fireEvent.change(screen.getByLabelText('Conteúdo JSON'), {
      target: { value: JSON.stringify(practitionerRef.legado) },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Validar JSON' }));
    fireEvent.click(screen.getByRole('button', { name: 'Avançar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Carregar campos legados' }));

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          valido: true,
          erros: [],
          resultado: practitionerRef.fhir,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Testar' }));
    const cardSucesso = within(await screen.findByRole('status'));
    expect(await cardSucesso.findByText('Motor real')).toBeInTheDocument();
    const resumoSaida = cardSucesso.getByText('Ver saída convertida do teste');
    expect(JSON.parse(resumoSaida.parentElement!.querySelector('pre')!.textContent!)).toEqual(
      practitionerRef.fhir
    );

    const corpoEnviado = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body)) as Record<
      string,
      unknown
    >;
    expect(corpoEnviado).toMatchObject({
      recurso: 'Practitioner',
      sentido: 'LEGADO_PARA_FHIR',
      exemploJson: practitionerRef.legado,
    });
    expect(salvar).not.toHaveBeenCalled();
    expect(screen.getByText('Rascunho (alterações não salvas)')).toBeInTheDocument();

    // Falha de conversão mapeia o caminho para a regra e permite abri-la no RuleDrawer
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          erro: 'FALHA_CONVERSAO',
          codigo: 'VALOR_INVALIDO',
          caminho: '$.profissional.identificador',
          mensagem: 'Nenhum dígito numérico encontrado.',
          detalhes: [
            {
              caminho: '$.profissional.identificador',
              codigo: 'VALOR_INVALIDO',
              mensagem: 'VALOR_INVALIDO: Nenhum dígito numérico encontrado.',
            },
          ],
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Testar' }));
    const cardFalha = within(await screen.findByRole('status'));
    expect(
      await cardFalha.findByText('A conversão do exemplo retornou falhas no motor.')
    ).toBeInTheDocument();
    fireEvent.click(cardFalha.getByRole('button', { name: 'Abrir regra' }));
    expect(
      within(screen.getByRole('complementary', { name: 'Regras de transformação' })).getByText(
        /apenas_numeros/
      )
    ).toBeInTheDocument();
    expect(salvar).not.toHaveBeenCalled();

    // Descarta o rascunho e comprova que a versão ativa inicial foi preservada
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.getByText('Rascunho sincronizado')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    expect(JSON.parse(screen.getByText(/"mapeamentos":/).textContent!)).toEqual(
      configAtivaInicial
    );
  });

  it('edita TRANSFORMACAO, EXPRESSAO, condicaoObrigatoriedade e regra básica, reimporta/salva e preserva rascunho e versão ativa em erro', async () => {
    const configAtivaInicial = structuredClone(MAPEAMENTO_BASICO_TESTE);
    const mock = criarMockMappingApi(configAtivaInicial);
    vi.spyOn(mappingGateway, 'buscarConfiguracaoAtiva').mockImplementation(() => mock.buscarConfiguracaoAtiva());
    const salvar = vi.spyOn(mappingGateway, 'salvarConfiguracao').mockImplementation((cfg) => mock.salvarConfiguracao(cfg));

    const { container } = render(<App />);
    await screen.findByText(/3 conexões ativas/i);

    // 1. Importa fixture MVP para o rascunho
    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Importar para rascunho' }));
    const arquivoMvp = new File([fixtureMvp], 'mapeamento-mvp-sintetico.json', { type: 'application/json' });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [arquivoMvp] } });
    await screen.findByText(/Configuração carregada no rascunho/);

    // 2. Edita TRANSFORMACAO em Patient.toFHIR (birthDate)
    fireEvent.click(screen.getByRole('button', { name: 'Mapeamento de campos' }));
    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), { target: { value: 'Patient' } });
    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
    fireEvent.click(screen.getByRole('button', { name: /Converter ou formatar valor.*birthDate/i }));

    let drawer = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
    expect(drawer.getByRole('radio', { name: 'Converter ou formatar valor' })).toBeChecked();
    expect(drawer.queryByLabelText(/Aplicar inversa automaticamente/i)).not.toBeInTheDocument();

    fireEvent.change(drawer.getByRole('textbox', { name: 'Parâmetro da transformação' }), {
      target: { value: 'formatar_data(dd/MM/yyyy, uuuu-MM-dd)' },
    });
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));
    expect(drawer.getByRole('alert')).toHaveTextContent(/uuuu/i);

    fireEvent.change(drawer.getByRole('combobox', { name: 'Função do catálogo' }), {
      target: { value: 'para_decimal' },
    });
    expect(drawer.getByRole('textbox', { name: 'Parâmetro da transformação' })).toHaveValue('para_decimal');
    fireEvent.change(drawer.getByRole('combobox', { name: 'Função do catálogo' }), {
      target: { value: 'formatar_data' },
    });
    fireEvent.change(drawer.getByRole('textbox', { name: 'Parâmetro da transformação' }), {
      target: { value: 'formatar_data(uuuuMMdd, uuuu-MM-dd)' },
    });
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));
    expect(screen.queryByRole('complementary', { name: 'Regras de transformação' })).not.toBeInTheDocument();

    // 3. Edita EXPRESSAO em ServiceRequest.toLegado (numeroPedido) permitindo caminhoOrigem = "$"
    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), { target: { value: 'ServiceRequest' } });
    fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));
    fireEvent.click(screen.getByRole('button', { name: /Aplicar fórmula JSONata.*numeroPedido/i }));

    drawer = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
    expect(drawer.getByRole('radio', { name: 'Aplicar fórmula JSONata' })).toBeChecked();
    const campoExpressao = drawer.getByRole('textbox', { name: 'Expressão JSONata' });
    expect(campoExpressao.tagName).toBe('TEXTAREA');

    fireEvent.change(campoExpressao, { target: { value: '($raiz.identifier[' } });
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));
    expect(drawer.getByRole('alert')).toHaveTextContent(/JSONata válida/i);

    fireEvent.change(drawer.getByRole('textbox', { name: 'Caminho de origem' }), { target: { value: '$' } });
    fireEvent.change(campoExpressao, { target: { value: '$raiz.identifier[0].value' } });
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));
    expect(screen.queryByRole('complementary', { name: 'Regras de transformação' })).not.toBeInTheDocument();

    // 4. Edita condicaoObrigatoriedade e regra básica em Observation
    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), { target: { value: 'Observation' } });
    fireEvent.click(screen.getByRole('button', { name: /Copiar valor.*unidade/i }));
    drawer = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
    expect(drawer.getByLabelText(/Aplicar inversa automaticamente/i)).toBeInTheDocument();

    fireEvent.change(drawer.getByRole('textbox', { name: 'Condição de obrigatoriedade' }), {
      target: { value: "status = 'final'" },
    });
    expect(drawer.getByRole('note')).toHaveTextContent(/ignora a condição de obrigatoriedade/i);
    expect(drawer.queryByLabelText(/Aplicar inversa automaticamente/i)).not.toBeInTheDocument();

    // Limpa em branco -> remove condição ao aplicar e reexibe inversa
    fireEvent.change(drawer.getByRole('textbox', { name: 'Condição de obrigatoriedade' }), {
      target: { value: '   ' },
    });
    expect(drawer.getByLabelText(/Aplicar inversa automaticamente/i)).toBeInTheDocument();
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));

    // Reabre, marca obrigatório + condição trimada e aplica
    fireEvent.click(screen.getByRole('button', { name: /Copiar valor.*unidade/i }));
    drawer = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
    fireEvent.click(drawer.getByRole('checkbox', { name: 'Campo obrigatório na conversão' }));
    fireEvent.change(drawer.getByRole('textbox', { name: 'Condição de obrigatoriedade' }), {
      target: { value: "  status = 'final'  " },
    });
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));

    // Edita regra básica em Observation.toFHIR (valueQuantity.unit)
    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
    fireEvent.click(screen.getByRole('button', { name: /Copiar valor.*valueQuantity\.unit/i }));
    drawer = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
    fireEvent.change(drawer.getByRole('textbox', { name: 'Caminho de origem' }), {
      target: { value: '$.unidadeMedida' },
    });
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));

    // 5. Exporta pela prévia, descarta, reimporta e salva preservando todas as edições
    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    const jsonExportado = screen.getByText(/"mapeamentos":/).textContent!;
    const configEditada = JSON.parse(jsonExportado) as MapeamentoConfig;

    const regraNascimento = configEditada.mapeamentos
      .find((m) => m.recurso === 'Patient')?.toFHIR
      .find((r) => r.caminhoDestino === 'birthDate');
    expect(regraNascimento).toMatchObject({
      tipoConversao: 'TRANSFORMACAO',
      parametroConversao: 'formatar_data(uuuuMMdd, uuuu-MM-dd)',
    });

    const regraPedido = configEditada.mapeamentos
      .find((m) => m.recurso === 'ServiceRequest')?.toLegado
      .find((r) => r.caminhoDestino === 'numeroPedido');
    expect(regraPedido).toMatchObject({
      caminhoOrigem: '$',
      tipoConversao: 'EXPRESSAO',
      parametroConversao: '$raiz.identifier[0].value',
    });

    const regraUnidadeLegado = configEditada.mapeamentos
      .find((m) => m.recurso === 'Observation')?.toLegado
      .find((r) => r.caminhoDestino === 'unidade');
    expect(regraUnidadeLegado).toMatchObject({
      obrigatorio: true,
      condicaoObrigatoriedade: "status = 'final'",
    });

    const regraUnidadeFhir = configEditada.mapeamentos
      .find((m) => m.recurso === 'Observation')?.toFHIR
      .find((r) => r.caminhoDestino === 'valueQuantity.unit');
    expect(regraUnidadeFhir?.caminhoOrigem).toBe('$.unidadeMedida');
    expect('condicaoObrigatoriedade' in regraUnidadeFhir!).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.getByText('Rascunho sincronizado')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Importar para rascunho' }));
    const arquivoExportado = new File([jsonExportado], 'mapeamento-config.json', { type: 'application/json' });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [arquivoExportado] } });
    await screen.findByText(/Configuração carregada no rascunho/);

    fireEvent.click(screen.getByRole('button', { name: 'Salvar mapeamento' }));
    await screen.findByText(/Configuração salva no armazenamento local/i);
    expect(salvar).toHaveBeenCalledWith(configEditada);
    expect(screen.getByText('Rascunho sincronizado')).toBeInTheDocument();

    // 6. Erro de importação inválida preserva rascunho editado e versão ativa salva
    fireEvent.click(screen.getByRole('button', { name: 'Mapeamento de campos' }));
    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), { target: { value: 'Observation' } });
    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
    fireEvent.click(screen.getByRole('button', { name: /Copiar valor.*valueQuantity\.unit/i }));
    drawer = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
    fireEvent.change(drawer.getByRole('textbox', { name: 'Caminho de origem' }), {
      target: { value: '$.unidadeRascunho' },
    });
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));
    expect(screen.getByText('Rascunho (alterações não salvas)')).toBeInTheDocument();

    const configInvalida = structuredClone(configEditada);
    configInvalida.mapeamentos
      .find((m) => m.recurso === 'Patient')!.toFHIR
      .find((r) => r.caminhoDestino === 'birthDate')!.parametroConversao = 'formatar_data(dd/MM/yyyy, uuuu-MM-dd)';
    configInvalida.mapeamentos
      .find((m) => m.recurso === 'Observation')!.toLegado
      .find((r) => r.caminhoDestino === 'unidade')!.condicaoObrigatoriedade = '(';

    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Importar e Ativar (UC-04)' }));
    const arquivoInvalido = new File([JSON.stringify(configInvalida)], 'invalida.json', { type: 'application/json' });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [arquivoInvalido] } });

    expect(await screen.findByText(/Importação rejeitada/i)).toBeInTheDocument();
    const alertaImportacao = within(screen.getByRole('status'));
    expect(alertaImportacao.getByText(/parametroConversao/i)).toBeInTheDocument();
    expect(alertaImportacao.getByText(/condicaoObrigatoriedade/i)).toBeInTheDocument();
    expect(screen.getByText('Rascunho (alterações não salvas)')).toBeInTheDocument();
    expect(screen.getByText(/"mapeamentos":/).textContent).toContain('"$.unidadeRascunho"');
    expect(await mock.buscarConfiguracaoAtiva()).toEqual(configEditada);
  });

  it('bloqueia inversão automática para TRANSFORMACAO, EXPRESSAO e regras com condicaoObrigatoriedade no hook', async () => {
    const mock = criarMockMappingApi(CONFIG_INICIAL_SINTETICA);
    const { result } = renderHook(() => useMappingWorkspace(mock, FHIR_CATALOG));
    await waitFor(() => expect(result.current.carregando).toBe(false));

    act(() => {
      expect(
        result.current.salvarRegraNoRascunho({
          regra: {
            tipoConversao: 'TRANSFORMACAO',
            caminhoOrigem: '$.nasc',
            caminhoDestino: 'birthDate',
            parametroConversao: 'formatar_data(dd/MM/uuuu, uuuu-MM-dd)',
            obrigatorio: false,
          },
          aplicarInversa: true,
        })
      ).toEqual({
        ok: false,
        erro: expect.stringContaining('TRANSFORMACAO'),
      });

      expect(
        result.current.salvarRegraNoRascunho({
          regra: {
            tipoConversao: 'EXPRESSAO',
            caminhoOrigem: '$',
            caminhoDestino: 'numeroPedido',
            parametroConversao: '$raiz.id',
            obrigatorio: true,
          },
          aplicarInversa: true,
        })
      ).toEqual({
        ok: false,
        erro: expect.stringContaining('EXPRESSAO'),
      });

      expect(
        result.current.salvarRegraNoRascunho({
          regra: {
            tipoConversao: 'DIRETA',
            caminhoOrigem: '$.status',
            caminhoDestino: 'situacao',
            parametroConversao: null,
            obrigatorio: true,
            condicaoObrigatoriedade: "status = 'final'",
          },
          aplicarInversa: true,
        })
      ).toEqual({
        ok: false,
        erro: expect.stringContaining('condição de obrigatoriedade'),
      });
    });
  });

  it('inicia sincronizado e preserva o modelo sintético ao descartar quando a API retorna 404 SEM_CONFIG_ATIVA', async () => {
    vi.spyOn(mappingGateway, 'buscarConfiguracaoAtiva').mockRejectedValueOnce(
      new SemConfigAtivaError()
    );

    render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    expect(screen.getByText('Rascunho sincronizado')).toBeInTheDocument();
    expect(screen.queryByText('Rascunho (alterações não salvas)')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Descartar' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), {
      target: { value: 'Observation' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Traduzir código por tabela.*status/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Remover conexão' }));

    expect(screen.getByText('Rascunho (alterações não salvas)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Descartar' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.getByText('Rascunho sincronizado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Descartar' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    expect(JSON.parse(screen.getByText(/"mapeamentos":/).textContent!)).toEqual(
      CONFIG_INICIAL_SINTETICA
    );
  });

  it('impede duplicação/sobrescrita de domínios e valida conflitos no sentido oposto ao aplicar inversa no RuleDrawer', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    // 1) Renomear domínio existente para nome já existente no RuleDrawer deve acusar erro sem duplicar
    fireEvent.click(
      screen.getByRole('button', { name: /Traduzir código por tabela.*code\.coding\[0\]\.code/i })
    );
    const drawer = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
    fireEvent.change(drawer.getByLabelText('Nome da tabela'), {
      target: { value: 'status_laudo' },
    });
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));
    expect(drawer.getByRole('alert')).toHaveTextContent(
      'Já existe um domínio com o nome "status_laudo".'
    );

    // 2) Criar novo domínio com nome já existente deve acusar erro sem sobrescrever
    fireEvent.change(drawer.getByLabelText('Selecionar domínio existente'), {
      target: { value: '__NOVO__' },
    });
    fireEvent.change(drawer.getByLabelText('Nome da tabela'), {
      target: { value: 'status_laudo' },
    });
    fireEvent.change(drawer.getByLabelText('Valor origem linha 1'), {
      target: { value: 'NOVO' },
    });
    fireEvent.change(drawer.getByLabelText('Código destino linha 1'), {
      target: { value: 'new' },
    });
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));
    expect(drawer.getByRole('alert')).toHaveTextContent(
      'Já existe um domínio com o nome "status_laudo".'
    );

    // 3) Criar tabela pré-existente com sufixo _inverso e validar bloqueio ao aplicar inversa
    fireEvent.change(drawer.getByLabelText('Nome da tabela'), {
      target: { value: 'tab_custom_inverso' },
    });
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));
    expect(
      screen.queryByRole('complementary', { name: 'Regras de transformação' })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Copiar valor.*intent/i }));
    const drawerInverso = within(
      screen.getByRole('complementary', { name: 'Regras de transformação' })
    );
    fireEvent.click(drawerInverso.getByRole('radio', { name: /Traduzir código por tabela/i }));
    fireEvent.change(drawerInverso.getByLabelText('Nome da tabela'), {
      target: { value: 'tab_custom' },
    });
    fireEvent.change(drawerInverso.getByLabelText('Valor origem linha 1'), {
      target: { value: 'A' },
    });
    fireEvent.change(drawerInverso.getByLabelText('Código destino linha 1'), {
      target: { value: 'B' },
    });
    expect(drawerInverso.getByRole('note')).toHaveTextContent(/"B".*fora do ValueSet R4/);
    fireEvent.click(drawerInverso.getByLabelText(/Aplicar inversa automaticamente/i));
    fireEvent.click(drawerInverso.getByRole('button', { name: 'Aplicar regra' }));
    expect(drawerInverso.getByRole('alert')).toHaveTextContent(
      /já existe um domínio com o nome "tab_custom_inverso"/i
    );
    fireEvent.click(drawerInverso.getByLabelText(/Aplicar inversa automaticamente/i));
    fireEvent.click(drawerInverso.getByRole('button', { name: 'Aplicar regra' }));
    expect(screen.queryByRole('complementary', { name: 'Regras de transformação' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    const validacao = within(await screen.findByRole('status'));
    expect(validacao.getByText('A validação encontrou pendências no mapeamento.')).toBeInTheDocument();
    expect(validacao.getAllByText(/"B".*fora do ValueSet R4/)).toHaveLength(1);

    // 4) aplicarInversa com conflito de destino no sentido oposto deve acusar erro
    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), {
      target: { value: 'Observation' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Legado → FHIR' }));
    fireEvent.click(screen.getByRole('button', { name: /Copiar valor.*valueQuantity\.unit/i }));
    const drawerObs = within(
      screen.getByRole('complementary', { name: 'Regras de transformação' })
    );
    fireEvent.change(drawerObs.getByLabelText('Caminho de origem'), {
      target: { value: '$.codigoExame' },
    });
    fireEvent.click(drawerObs.getByLabelText(/Aplicar inversa automaticamente/i));
    fireEvent.click(drawerObs.getByRole('button', { name: 'Aplicar regra' }));
    expect(drawerObs.getByRole('alert')).toHaveTextContent(
      /Inversão automática bloqueada no sentido oposto/i
    );
    fireEvent.click(drawerObs.getByRole('button', { name: 'Cancelar' }));

    // Confirma que status_laudo original não foi sobrescrito nem duplicado
    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    const configPreview = JSON.parse(screen.getByText(/"mapeamentos":/).textContent!) as MapeamentoConfig;
    const dominiosStatusLaudo = configPreview.dominios.filter((d) => d.nome === 'status_laudo');
    expect(dominiosStatusLaudo).toHaveLength(1);
    expect(dominiosStatusLaudo[0]?.equivalencia).toEqual(
      CONFIG_INICIAL_SINTETICA.dominios.find((d) => d.nome === 'status_laudo')?.equivalencia
    );
  });

  it('permite atualizar regra recíproca existente ao reaplicar inversa automaticamente no RuleDrawer', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);

    // Seleciona Observation (Legado -> FHIR), onde valueQuantity.unit <-> unidade já são recíprocas
    fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), {
      target: { value: 'Observation' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Copiar valor.*valueQuantity\.unit/i }));
    const drawerDireta = within(
      screen.getByRole('complementary', { name: 'Regras de transformação' })
    );
    fireEvent.click(drawerDireta.getByLabelText('Campo obrigatório na conversão'));
    fireEvent.click(drawerDireta.getByLabelText(/Aplicar inversa automaticamente/i));
    fireEvent.click(drawerDireta.getByRole('button', { name: 'Aplicar regra' }));
    expect(
      screen.queryByRole('complementary', { name: 'Regras de transformação' })
    ).not.toBeInTheDocument();

    // Converte para DOMINIO com inversa e depois reabre e atualiza mantendo aplicarInversa
    fireEvent.click(screen.getByRole('button', { name: /Copiar valor.*valueQuantity\.unit/i }));
    const drawerDominio1 = within(
      screen.getByRole('complementary', { name: 'Regras de transformação' })
    );
    fireEvent.click(drawerDominio1.getByRole('radio', { name: /Traduzir código por tabela/i }));
    fireEvent.change(drawerDominio1.getByLabelText('Nome da tabela'), {
      target: { value: 'tab_unidade_p2' },
    });
    fireEvent.change(drawerDominio1.getByLabelText('Valor origem linha 1'), {
      target: { value: 'MG' },
    });
    fireEvent.change(drawerDominio1.getByLabelText('Código destino linha 1'), {
      target: { value: 'mg/dL' },
    });
    fireEvent.click(drawerDominio1.getByLabelText(/Aplicar inversa automaticamente/i));
    fireEvent.click(drawerDominio1.getByRole('button', { name: 'Aplicar regra' }));
    expect(
      screen.queryByRole('complementary', { name: 'Regras de transformação' })
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Traduzir código por tabela.*valueQuantity\.unit/i })
    );
    const drawerDominio2 = within(
      screen.getByRole('complementary', { name: 'Regras de transformação' })
    );
    fireEvent.change(drawerDominio2.getByLabelText('Código destino linha 1'), {
      target: { value: 'mg/dl' },
    });
    fireEvent.click(drawerDominio2.getByLabelText(/Aplicar inversa automaticamente/i));
    fireEvent.click(drawerDominio2.getByRole('button', { name: 'Aplicar regra' }));
    expect(
      screen.queryByRole('complementary', { name: 'Regras de transformação' })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    const configPreview = JSON.parse(screen.getByText(/"mapeamentos":/).textContent!) as MapeamentoConfig;
    const obsMap = configPreview.mapeamentos.find((m) => m.recurso === 'Observation');
    const regrasUnidade = obsMap?.toLegado.filter((r) => r.caminhoDestino === 'unidade') ?? [];
    expect(regrasUnidade).toHaveLength(1);
    expect(regrasUnidade[0]).toMatchObject({
      tipoConversao: 'DOMINIO',
      caminhoOrigem: '$.valueQuantity.unit',
      caminhoDestino: 'unidade',
      parametroConversao: 'tab_unidade_p2_inverso',
      obrigatorio: true,
    });
    expect(
      configPreview.dominios.find((d) => d.nome === 'tab_unidade_p2_inverso')?.equivalencia
    ).toEqual({ 'mg/dl': 'MG' });
  });

  it('importa os três exemplos JSON completos do guia, valida cada um e carrega suas regras no RuleDrawer', async () => {
    const clipboard = vi.fn().mockResolvedValue(undefined);
    const propriedade = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: clipboard },
    });

    try {
      const { container } = render(<App />);
      await screen.findByText(/8 conexões ativas/i);

      fireEvent.click(screen.getByRole('button', { name: 'Guia do mapeamento' }));
      const guia = within(screen.getByRole('region', { name: 'Como configurar um mapeamento' }));

      const botoesExemplos = [
        'Copiar exemplo json · transformacao',
        'Copiar exemplo json · expressao',
        'Copiar exemplo json · obrigatoriedade condicional',
      ] as const;
      const jsonsCopiados: string[] = [];
      for (const rotulo of botoesExemplos) {
        fireEvent.click(guia.getByRole('button', { name: rotulo }));
        await waitFor(() => expect(clipboard).toHaveBeenCalledTimes(jsonsCopiados.length + 1));
        jsonsCopiados.push(String(clipboard.mock.lastCall?.[0]));
      }

      for (const [idx, conteudo] of jsonsCopiados.entries()) {
        fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
        expect(container.querySelector('input[type="file"]')?.getAttribute('accept')).toBe(
          '.json,application/json'
        );
        fireEvent.click(screen.getByRole('button', { name: 'Importar para rascunho' }));
        const arquivo = new File([conteudo], `exemplo-guia-${idx + 1}.json`, {
          type: 'application/json',
        });
        fireEvent.change(container.querySelector('input[type="file"]')!, {
          target: { files: [arquivo] },
        });
        await screen.findByText(/Configuração carregada no rascunho/);

        const parsed = JSON.parse(conteudo) as MapeamentoConfig;
        const recurso = parsed.mapeamentos[0]!.recurso;
        const sentido = parsed.mapeamentos[0]!.toFHIR.length > 0 ? 'Legado → FHIR' : 'FHIR → Legado';
        fireEvent.click(screen.getByRole('button', { name: 'Mapeamento de campos' }));
        fireEvent.change(screen.getByRole('combobox', { name: /Recurso FHIR/ }), {
          target: { value: recurso },
        });
        fireEvent.click(screen.getByRole('button', { name: sentido }));
        fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
        await screen.findByText(/Validação local \(mock\) concluída sem erros/i);
      }

      // O 3º exemplo importado é Observation com para_decimal + condicaoObrigatoriedade
      fireEvent.click(screen.getByRole('button', { name: /Converter ou formatar valor.*valueQuantity\.value/i }));
      const drawer = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
      expect(drawer.getByRole('textbox', { name: 'Parâmetro da transformação' })).toHaveValue(
        'para_decimal'
      );
      expect(drawer.getByRole('textbox', { name: 'Condição de obrigatoriedade' })).toHaveValue(
        "situacao = 'LIBERADO'"
      );
      fireEvent.click(drawer.getByRole('button', { name: /Fechar/i }));
    } finally {
      if (propriedade) Object.defineProperty(navigator, 'clipboard', propriedade);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('bloqueia a ação Reativar versão no modo mock e quando offline', async () => {
    render(<App />);
    await screen.findByText(/8 conexões ativas/i);
    expect(screen.getByRole('button', { name: 'Reativar versão' })).toBeDisabled();

    const gatewayMock = criarMockMappingApi(CONFIG_INICIAL_SINTETICA);
    const { result } = renderHook(() => useMappingWorkspace(gatewayMock, FHIR_CATALOG));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    await act(async () => {
      await result.current.reativarVersao(1);
    });
    expect(result.current.resultadoOperacao).toMatchObject({
      acao: 'REATIVAR',
      sucesso: false,
      mensagemResumo: expect.stringContaining('modo mock local'),
    });

    vi.spyOn(httpMappingApi, 'buscarConfiguracaoAtiva').mockRejectedValueOnce(new Error('HTTP 503'));
    render(<App gateway={httpMappingApi} />);
    await screen.findByText(/modo offline/i);
    const botoesReativar = screen.getAllByRole('button', { name: 'Reativar versão' });
    expect(botoesReativar.every((btn) => (btn as HTMLButtonElement).disabled)).toBe(true);
  });

  it.each([
    { usuario: 'editor', papel: 'EDITOR' as const, senha: 'senha-editor', token: 'csrf-editor-reativar' },
    { usuario: 'administrador', papel: 'ADMINISTRADOR' as const, senha: 'senha-admin', token: 'csrf-admin-reativar' },
  ])('reativa versão histórica (200) para $papel na tela de Mapeamento e recarrega a configuração ativa', async ({ usuario, papel, senha, token }) => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario, papel }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 2, conteudo: fixtureMvp }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    render(<App auth={criarAuthHttpParaTeste()} gateway={httpMappingApi} />);
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: usuario } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: senha } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await screen.findByText(/8 conexões ativas/i);

    const botaoReativar = screen.getByRole('button', { name: 'Reativar versão' });
    expect(botaoReativar).toBeEnabled();
    fireEvent.click(botaoReativar);

    const modal = within(screen.getByRole('dialog', { name: 'Reativar versão histórica' }));
    fireEvent.change(modal.getByLabelText('Número da versão'), { target: { value: '0' } });
    fireEvent.click(modal.getByRole('button', { name: 'Confirmar reativação' }));
    expect(modal.getByRole('alert')).toHaveTextContent(/inteiro positivo/i);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            versao: 1,
            ativa: true,
            validada: true,
            criadoEm: '2026-12-01T10:00:00',
            criadoPor: 'editor',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ versao: 1, conteudo: JSON.stringify(MAPEAMENTO_BASICO_TESTE) }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    fireEvent.change(modal.getByLabelText('Número da versão'), { target: { value: '1' } });
    fireEvent.click(modal.getByRole('button', { name: 'Confirmar reativação' }));

    const status = within(await screen.findByRole('status'));
    expect(status.getByText('Versão 1 reativada e configuração ativa recarregada.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Rascunho sincronizado')).toBeInTheDocument();

    const chamadaReativar = fetchSpy.mock.calls.find(
      ([url]) => url === '/api/config/versoes/1/reativar'
    );
    expect(chamadaReativar?.[1]).toMatchObject({
      method: 'POST',
      headers: {
        Authorization: codificarBasicAuth(usuario, senha),
        'X-XSRF-TOKEN': token,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    expect(JSON.parse(screen.getByText(/"mapeamentos":/).textContent!)).toEqual(MAPEAMENTO_BASICO_TESTE);
  });

  it('trata erro 404 VERSAO_NAO_ENCONTRADA e 403 OperationOutcome na reativação preservando a configuração ativa', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario: 'editor', papel: 'EDITOR' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'csrf-editor-404' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 2, conteudo: fixtureMvp }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    render(<App auth={criarAuthHttpParaTeste()} gateway={httpMappingApi} />);
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'editor' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-editor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await screen.findByText(/8 conexões ativas/i);

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          erro: 'VERSAO_NAO_ENCONTRADA',
          mensagem: 'Versão de configuração não encontrada',
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reativar versão' }));
    const modal = within(screen.getByRole('dialog', { name: 'Reativar versão histórica' }));
    fireEvent.change(modal.getByLabelText('Número da versão'), { target: { value: '999999' } });
    fireEvent.click(modal.getByRole('button', { name: 'Confirmar reativação' }));

    const alerta404 = within(await screen.findByRole('status'));
    expect(alerta404.getByText('Versão 999999 não encontrada.')).toBeInTheDocument();
    expect(alerta404.getByText('VERSAO_NAO_ENCONTRADA', { selector: 'code' })).toBeInTheDocument();
    expect(alerta404.getByText(/Versão de configuração não encontrada/i)).toBeInTheDocument();
    expect(fetchSpy.mock.calls.filter(([url]) => url === '/api/config/ativa')).toHaveLength(1);
    expect(screen.getByText(/8 conexões ativas/i)).toBeInTheDocument();

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          resourceType: 'OperationOutcome',
          issue: [{ severity: 'error', code: 'forbidden', diagnostics: 'Acesso negado' }],
        }),
        { status: 403, headers: { 'Content-Type': 'application/fhir+json' } }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reativar versão' }));
    const modal403 = within(screen.getByRole('dialog', { name: 'Reativar versão histórica' }));
    fireEvent.change(modal403.getByLabelText('Número da versão'), { target: { value: '1' } });
    fireEvent.click(modal403.getByRole('button', { name: 'Confirmar reativação' }));

    const alerta403 = within(await screen.findByRole('status'));
    expect(alerta403.getByText('Acesso negado ao tentar reativar a versão.')).toBeInTheDocument();
    expect(alerta403.getByText('Acesso negado (HTTP 403)', { selector: 'code' })).toBeInTheDocument();
    expect(alerta403.getByText(/Acesso negado$/i)).toBeInTheDocument();
  });

  it('exibe resumo de sucesso parcial quando POST reativar retorna 200 mas GET /api/config/ativa falha', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario: 'editor', papel: 'EDITOR' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'csrf-editor-p2' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 2, conteudo: fixtureMvp }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    render(<App auth={criarAuthHttpParaTeste()} gateway={httpMappingApi} />);
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'editor' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-editor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await screen.findByText(/8 conexões ativas/i);

    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            versao: 1,
            ativa: true,
            validada: true,
            criadoEm: '2026-12-01T10:00:00',
            criadoPor: 'editor',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(new Response('Service Unavailable', { status: 503 }));

    fireEvent.click(screen.getByRole('button', { name: 'Reativar versão' }));
    const modal = within(screen.getByRole('dialog', { name: 'Reativar versão histórica' }));
    fireEvent.change(modal.getByLabelText('Número da versão'), { target: { value: '1' } });
    fireEvent.click(modal.getByRole('button', { name: 'Confirmar reativação' }));

    const status = within(await screen.findByRole('status'));
    expect(
      status.getByText('Versão 1 reativada no servidor, mas falhou o recarregamento da configuração ativa.')
    ).toBeInTheDocument();
    expect(status.queryByText(/Modo offline/i)).not.toBeInTheDocument();
    expect(
      status.getByText('Recarga da configuração ativa (/api/config/ativa)', { selector: 'code' })
    ).toBeInTheDocument();
    expect(status.getByText(/Falha ao buscar configuração ativa \(HTTP 503\)/i)).toBeInTheDocument();
    expect(status.getByText('Editor desatualizado')).toBeInTheDocument();
    expect(screen.getByText(/8 conexões ativas/i)).toBeInTheDocument();
  });

  it('preserva edições no rascunho e mantém isDirty quando uma edição ocorre durante salvamento pendente', async () => {
    type ResultadoSalvar = ResultadoOperacao & { configConfirmada?: MapeamentoConfig };
    let resolverSave!: (res: ResultadoSalvar) => void;
    const salvarSpy = vi
      .spyOn(mappingGateway, 'salvarConfiguracao')
      .mockImplementation(
        () =>
          new Promise<ResultadoSalvar>((resolve) => {
            resolverSave = resolve;
          })
      );

    render(<App />);
    await screen.findByText(/8 conexões ativas/i);
    expect(screen.getByText('Rascunho sincronizado')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar mapeamento' }));
    await waitFor(() => expect(salvarSpy).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Salvar mapeamento' })).toBeDisabled();

    const chamadaSave = salvarSpy.mock.calls[0];
    if (!chamadaSave) throw new Error('salvarConfiguracao não foi chamada');
    const configSubmetida = structuredClone(chamadaSave[0]);

    // Edita o rascunho enquanto o POST /api/config ainda está pendente
    fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));
    fireEvent.click(screen.getByRole('button', { name: /CLINICA_DEMO/i }));
    const drawer = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
    fireEvent.change(drawer.getByRole('textbox', { name: 'Valor constante' }), {
      target: { value: 'CLINICA_ATUALIZADA_EM_VOO' },
    });
    fireEvent.click(drawer.getByRole('button', { name: 'Aplicar regra' }));

    expect(screen.getByRole('button', { name: /CLINICA_ATUALIZADA_EM_VOO/i })).toBeInTheDocument();
    expect(screen.getByText('Rascunho (alterações não salvas)')).toBeInTheDocument();

    // Abre outra regra no RuleDrawer antes de o POST resolver
    fireEvent.click(screen.getByRole('button', { name: /Copiar valor.*intencaoPedido/i }));
    expect(screen.getByRole('complementary', { name: 'Regras de transformação' })).toBeInTheDocument();

    await act(async () => {
      resolverSave({
        acao: 'SALVAR',
        sucesso: true,
        timestamp: '2026-12-04T21:20:00-03:00',
        mensagemResumo: 'Configuração salva com sucesso.',
        erros: [],
        avisos: [],
        configConfirmada: configSubmetida,
      });
    });

    await screen.findByText('Configuração salva com sucesso.');
    expect(screen.getByRole('button', { name: 'Salvar mapeamento' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /CLINICA_ATUALIZADA_EM_VOO/i })).toBeInTheDocument();
    expect(screen.getByText('Rascunho (alterações não salvas)')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Regras de transformação' })).toBeInTheDocument();

    // Descartar alterações deve voltar para a configuração confirmada pelo servidor
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.getByRole('button', { name: /CLINICA_DEMO/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /CLINICA_ATUALIZADA_EM_VOO/i })).not.toBeInTheDocument();
    expect(screen.getByText('Rascunho sincronizado')).toBeInTheDocument();
  });

  it('bloqueia salvamento e ativação quando GET /api/config/ativa falha após reativação e reabilita após Recarregar do servidor', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario: 'editor', papel: 'EDITOR' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'csrf-editor-conf01' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 2, conteudo: fixtureMvp }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    render(<App auth={criarAuthHttpParaTeste()} gateway={httpMappingApi} />);
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'editor' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-editor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await screen.findByText(/8 conexões ativas/i);

    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            versao: 1,
            ativa: true,
            validada: true,
            criadoEm: '2026-12-01T10:00:00',
            criadoPor: 'editor',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(new Response('Service Unavailable', { status: 503 }));

    fireEvent.click(screen.getByRole('button', { name: 'Reativar versão' }));
    const modal = within(screen.getByRole('dialog', { name: 'Reativar versão histórica' }));
    fireEvent.change(modal.getByLabelText('Número da versão'), { target: { value: '1' } });
    fireEvent.click(modal.getByRole('button', { name: 'Confirmar reativação' }));

    const alertaPersistente = await screen.findByRole('alert');
    expect(alertaPersistente).toHaveTextContent(/Editor desatualizado/i);
    const botaoRecarregar = within(alertaPersistente).getByRole('button', {
      name: 'Recarregar do servidor',
    });
    expect(botaoRecarregar).toBeEnabled();

    const botaoSalvar = screen.getByRole('button', { name: 'Salvar mapeamento' });
    expect(botaoSalvar).toBeDisabled();
    expect(botaoSalvar).toHaveAttribute('title', expect.stringMatching(/Editor desatualizado/i));

    fireEvent.click(screen.getByRole('button', { name: 'Prévia do mapeamento' }));
    const botaoImportarEAtivar = screen.getByRole('button', { name: 'Importar e Ativar (UC-04)' });
    expect(botaoImportarEAtivar).toBeDisabled();

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          valida: true,
          erros: [],
          avisos: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    await screen.findByText('Configuração validada com sucesso pelo servidor.');
    expect(screen.getByRole('alert')).toHaveTextContent(/Editor desatualizado/i);
    expect(screen.getByRole('button', { name: 'Recarregar do servidor' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Salvar mapeamento' })).toBeDisabled();

    const chamadasPostConfig = fetchSpy.mock.calls.filter(
      ([url, init]) => url === '/api/config' && (init?.method ?? 'GET') === 'POST'
    );
    expect(chamadasPostConfig).toHaveLength(0);

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          versao: 1,
          conteudo: JSON.stringify(MAPEAMENTO_BASICO_TESTE),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    fireEvent.click(screen.getByRole('button', { name: 'Recarregar do servidor' }));

    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Salvar mapeamento' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Importar e Ativar (UC-04)' })).toBeEnabled();
    expect(await screen.findByText('Configuração ativa recarregada do servidor.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mapeamento de campos' }));
    expect(await screen.findByText(/0 conexões ativas/i)).toBeInTheDocument();
  });

  it('recusa enviar POST /api/config via guarda defensiva de salvarMapeamento e importarEAtivarConfiguracao quando editorDesatualizado é true', async () => {
    const gatewayCustom = {
      ...criarMockMappingApi(CONFIG_INICIAL_SINTETICA),
      modoMock: false,
      buscarConfiguracaoAtiva: vi
        .fn()
        .mockResolvedValueOnce(CONFIG_INICIAL_SINTETICA)
        .mockRejectedValueOnce(new Error('Falha de rede na recarga')),
      reativarVersao: vi.fn().mockResolvedValue({
        acao: 'REATIVAR' as const,
        sucesso: true,
        timestamp: '2026-12-04T21:50:00',
        mensagemResumo: 'Versão 1 reativada.',
        erros: [],
        avisos: [],
        versaoReativada: {
          versao: 1,
          ativa: true,
          validada: true,
          criadoEm: '2026-12-01T10:00:00',
          criadoPor: 'editor',
        },
      }),
      salvarConfiguracao: vi.fn(),
    };

    const { result } = renderHook(() => useMappingWorkspace(gatewayCustom, FHIR_CATALOG));
    await waitFor(() => {
      expect(result.current.estadoConexao).toBe('SINCRONIZADO');
    });

    await act(async () => {
      await result.current.reativarVersao(1);
    });
    expect(result.current.editorDesatualizado).toBe(true);

    await act(async () => {
      await result.current.salvarMapeamento();
    });
    expect(gatewayCustom.salvarConfiguracao).not.toHaveBeenCalled();
    expect(result.current.resultadoOperacao?.sucesso).toBe(false);

    await act(async () => {
      await result.current.importarEAtivarConfiguracao(MAPEAMENTO_BASICO_TESTE);
    });
    expect(gatewayCustom.salvarConfiguracao).not.toHaveBeenCalled();
    expect(result.current.resultadoOperacao?.sucesso).toBe(false);
  });

  it('limpa a regra em edição no RuleDrawer ao clicar em Recarregar do servidor após falha na recarga pós-reativação', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario: 'editor', papel: 'EDITOR' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'csrf-editor-p2' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 2, conteudo: fixtureMvp }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    render(<App auth={criarAuthHttpParaTeste()} gateway={httpMappingApi} />);
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'editor' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-editor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await screen.findByText(/8 conexões ativas/i);

    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            versao: 1,
            ativa: true,
            validada: true,
            criadoEm: '2026-12-01T10:00:00',
            criadoPor: 'editor',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(new Response('Service Unavailable', { status: 503 }));

    fireEvent.click(screen.getByRole('button', { name: 'Reativar versão' }));
    const modal = within(screen.getByRole('dialog', { name: 'Reativar versão histórica' }));
    fireEvent.change(modal.getByLabelText('Número da versão'), { target: { value: '1' } });
    fireEvent.click(modal.getByRole('button', { name: 'Confirmar reativação' }));

    await screen.findByRole('alert');

    // Abre uma regra no RuleDrawer enquanto o editor está desatualizado
    fireEvent.click(screen.getByRole('button', { name: 'FHIR → Legado' }));
    fireEvent.click(screen.getByRole('button', { name: /CLINICA_DEMO/i }));
    const drawer = within(screen.getByRole('complementary', { name: 'Regras de transformação' }));
    expect(drawer.getByRole('textbox', { name: 'Valor constante' })).toHaveValue('CLINICA_DEMO');

    const conteudoReativado = fixtureMvp.replace('CLINICA_DEMO', 'CLINICA_REATIVADA_SERVIDOR');
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          versao: 1,
          conteudo: conteudoReativado,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Recarregar do servidor' }));

    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
    expect(
      screen.queryByRole('complementary', { name: 'Regras de transformação' })
    ).not.toBeInTheDocument();
    expect(await screen.findByText('Configuração ativa recarregada do servidor.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /CLINICA_REATIVADA_SERVIDOR/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /CLINICA_DEMO/i })).not.toBeInTheDocument();
  });

  it('permite Validar, Salvar e Importar e Ativar com variantes Observation.value[x] mutuamente exclusivas', async () => {
    const mock = criarMockMappingApi(CONFIG_INICIAL_SINTETICA);
    const { result } = renderHook(() => useMappingWorkspace(mock, FHIR_CATALOG));
    await waitFor(() => expect(result.current.carregando).toBe(false));

    const configMutuamenteExclusiva = structuredClone(CONFIG_INICIAL_SINTETICA);
    const observation = configMutuamenteExclusiva.mapeamentos.find(
      ({ recurso }) => recurso === 'Observation'
    )!;
    observation.toFHIR = observation.toFHIR.filter(
      (regra) => !regra.caminhoDestino.startsWith('valueQuantity.')
    );
    observation.toFHIR.push(
      {
        caminhoDestino: 'valueQuantity.value',
        tipoConversao: 'EXPRESSAO',
        caminhoOrigem: '$.resultadoNumerico',
        parametroConversao: '$exists(resultadoNumerico) ? $number(resultadoNumerico) : null',
        obrigatorio: true,
        condicaoObrigatoriedade: '$exists(resultadoNumerico)',
      },
      {
        caminhoDestino: 'valueString',
        tipoConversao: 'DIRETA',
        caminhoOrigem: '$.resultadoTexto',
        parametroConversao: null,
        obrigatorio: true,
        condicaoObrigatoriedade: '$exists(resultadoTexto)',
      }
    );

    await act(async () => {
      await result.current.importarEAtivarConfiguracao(configMutuamenteExclusiva);
    });
    expect(result.current.resultadoOperacao?.acao).toBe('IMPORTAR');
    expect(result.current.resultadoOperacao?.sucesso).toBe(true);
    expect(result.current.resultadoOperacao?.erros).toEqual([]);

    await act(async () => {
      await result.current.validarMapeamento();
    });
    expect(result.current.resultadoOperacao?.acao).toBe('VALIDAR');
    expect(result.current.resultadoOperacao?.sucesso).toBe(true);
    expect(result.current.resultadoOperacao?.erros).toEqual([]);

    await act(async () => {
      await result.current.salvarMapeamento();
    });
    expect(result.current.resultadoOperacao?.acao).toBe('SALVAR');
    expect(result.current.resultadoOperacao?.sucesso).toBe(true);
    expect(result.current.resultadoOperacao?.erros).toEqual([]);
  });
});
