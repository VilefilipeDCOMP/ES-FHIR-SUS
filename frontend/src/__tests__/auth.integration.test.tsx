import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import backendConfigPadraoRaw from '../../../fhirsus/src/main/resources/mapeamento-mvp-sintetico.json?raw';
import App from '../App';
import {
  CONFIG_INICIAL_SINTETICA,
  EXEMPLOS_SINTETICOS,
} from '../data/syntheticExamples';
import {
  codificarBasicAuth,
  definirCredencialBasic,
  definirTokenCsrf,
  httpAuthApi,
  limparCredencialBasic,
  obterCabecalhoAuth,
  obterTokenCsrf,
  type AuthGateway,
} from '../services/authApi';
import { httpMappingApi } from '../services/httpMappingApi';

function criarAuthHttpParaTeste(): AuthGateway {
  return {
    ...httpAuthApi,
    modoAutenticacaoAtivo: true,
  };
}

function respostaOperationOutcome(status: 401 | 403, code: string, diagnostics: string): Response {
  return new Response(
    JSON.stringify({
      resourceType: 'OperationOutcome',
      issue: [
        {
          severity: 'error',
          code,
          diagnostics,
        },
      ],
    }),
    {
      status,
      headers: { 'Content-Type': 'application/fhir+json' },
    }
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  limparCredencialBasic();
});

describe('Autenticação HTTP Basic, CSRF e Auditoria por Papel (FE-03 / DB-01)', () => {
  it('exige login inicial, rejeita credencial inválida (401 OperationOutcome) sem persistir sessão', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<App auth={criarAuthHttpParaTeste()} gateway={httpMappingApi} />);

    expect(screen.getByRole('heading', { name: 'Acesso à plataforma' })).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Informe usuário e senha.');

    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(401, 'login', 'Credenciais ausentes ou inválidas')
    );

    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'editor' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-errada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Credenciais ausentes ou inválidas');
    expect(obterCabecalhoAuth()).toBeNull();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/auth/me',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: codificarBasicAuth('editor', 'senha-errada'),
          'X-Requested-With': 'XMLHttpRequest',
        }),
      })
    );
  });

  it('permite EDITOR operar no mapeamento com X-XSRF-TOKEN, exibe 403 do servidor em /api/auditoria e permite ADMINISTRADOR consultar (200)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // 1. Login como EDITOR (retorna X-XSRF-TOKEN) + carga da configuração ativa
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario: 'editor', papel: 'EDITOR' }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'X-XSRF-TOKEN': 'csrf-token-editor-01',
          },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 1, conteudo: backendConfigPadraoRaw }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    render(<App auth={criarAuthHttpParaTeste()} gateway={httpMappingApi} />);

    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'editor' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-editor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await screen.findByText(/8 conexões ativas/i);
    expect(screen.getByText('EDITOR')).toBeInTheDocument();
    expect(screen.getByText('editor')).toBeInTheDocument();
    expect(obterTokenCsrf()).toBe('csrf-token-editor-01');

    // 2. POST /api/config/validar envia Authorization Basic + X-XSRF-TOKEN
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ valida: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));
    await screen.findByText('Configuração validada com sucesso pelo servidor.');

    const chamadaValidar = fetchSpy.mock.calls.find(([url]) => url === '/api/config/validar');
    expect(chamadaValidar?.[1]).toMatchObject({
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: codificarBasicAuth('editor', 'senha-editor'),
        'X-XSRF-TOKEN': 'csrf-token-editor-01',
        'X-Requested-With': 'XMLHttpRequest',
      },
    });

    // 3. EDITOR acessa Auditoria -> servidor responde 403 com OperationOutcome
    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(403, 'forbidden', 'Acesso negado')
    );
    const menu = within(screen.getByRole('navigation', { name: 'Menu principal' }));
    fireEvent.click(menu.getByRole('button', { name: 'Auditoria' }));

    const alerta403 = await screen.findByRole('alert');
    expect(alerta403).toHaveTextContent('Acesso negado pelo servidor (HTTP 403)');
    expect(alerta403).toHaveTextContent('Acesso negado');
    expect(alerta403).toHaveTextContent('EDITOR');

    // 4. Logout limpa credenciais e permite entrar como ADMINISTRADOR
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(screen.getByRole('heading', { name: 'Acesso à plataforma' })).toBeInTheDocument();
    expect(obterCabecalhoAuth()).toBeNull();
    expect(obterTokenCsrf()).toBeNull();

    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ usuario: 'administrador', papel: 'ADMINISTRADOR' }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'X-XSRF-TOKEN': 'csrf-token-admin-02',
            },
          }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 2, conteudo: backendConfigPadraoRaw }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'administrador' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-admin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await screen.findByText(/8 conexões ativas/i);
    expect(screen.getByText('ADMINISTRADOR')).toBeInTheDocument();

    // 5. ADMINISTRADOR consulta /api/auditoria e recebe 200 com a trilha
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            datahora: '2026-12-02T18:10:00',
            versaoAtual: 2,
            versaoAnterior: 1,
            responsavel: 'editor',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const menuAdmin = within(screen.getByRole('navigation', { name: 'Menu principal' }));
    fireEvent.click(menuAdmin.getByRole('button', { name: 'Auditoria' }));

    const tabela = await screen.findByRole('table');
    expect(within(tabela).getByText('2026-12-02T18:10:00')).toBeInTheDocument();
    expect(within(tabela).getByText('v2')).toBeInTheDocument();
    expect(within(tabela).getByText('v1')).toBeInTheDocument();
    expect(within(tabela).getByText('editor')).toBeInTheDocument();
  });

  it('retorna à tela de login exibindo o motivo quando uma operação recebe 401', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario: 'editor', papel: 'EDITOR' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'csrf-1' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 1, conteudo: backendConfigPadraoRaw }), {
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
      respostaOperationOutcome(401, 'login', 'Credenciais revogadas ou inválidas')
    );
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));

    expect(
      await screen.findByRole('heading', { name: 'Acesso à plataforma' })
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Credenciais revogadas ou inválidas');
    expect(obterCabecalhoAuth()).toBeNull();
  });

  it('envia X-Requested-With: XMLHttpRequest em todas as requisições da API para suprimir desafio Basic nativo', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // Sem credenciais armazenadas: GET /api/config/ativa e GET /api/auditoria ainda enviam X-Requested-With
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 1, conteudo: backendConfigPadraoRaw }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    await httpMappingApi.buscarConfiguracaoAtiva();
    await httpAuthApi.consultarAuditoria();

    // Com sessão ativa: restaurarSessao, buscarConfiguracaoAtiva, validar, testar, salvar e consultarAuditoria
    const basicHeader = codificarBasicAuth('administrador', 'senha-admin');
    definirCredencialBasic(basicHeader);
    definirTokenCsrf('csrf-token-xyz');

    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario: 'administrador', papel: 'ADMINISTRADOR' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'csrf-token-xyz' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 1, conteudo: backendConfigPadraoRaw }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ valida: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ valido: true, erros: [], resultado: {} }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    await httpAuthApi.restaurarSessao();
    await httpMappingApi.buscarConfiguracaoAtiva();
    await httpMappingApi.validarConfiguracao(CONFIG_INICIAL_SINTETICA);
    await httpMappingApi.testarConversao({
      config: CONFIG_INICIAL_SINTETICA,
      recurso: 'ServiceRequest',
      sentido: 'FHIR_PARA_LEGADO',
      exemploJson: EXEMPLOS_SINTETICOS.ServiceRequest.fhir,
    });
    await httpMappingApi.salvarConfiguracao(CONFIG_INICIAL_SINTETICA);
    await httpAuthApi.consultarAuditoria();

    expect(fetchSpy).toHaveBeenCalledTimes(8);
    for (const [, init] of fetchSpy.mock.calls) {
      const headers = new Headers(init?.headers);
      expect(headers.get('X-Requested-With')).toBe('XMLHttpRequest');
    }
  });
});
