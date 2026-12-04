import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import backendConfigPadraoRaw from '../../../fhirsus/src/main/resources/mapeamento-mvp-sintetico.json?raw';
import App from '../App';
import { UsersPanel } from '../components/users/UsersPanel';
import {
  CONFIG_INICIAL_SINTETICA,
  EXEMPLOS_SINTETICOS,
} from '../data/syntheticExamples';
import {
  AcessoNegadoError,
  codificarBasicAuth,
  definirCredencialBasic,
  definirTokenCsrf,
  GestaoUsuariosApiError,
  httpAuthApi,
  limparCredencialBasic,
  NaoAutenticadoError,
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

function respostaOperationOutcome(
  status: 400 | 401 | 403 | 404 | 409,
  code: string,
  diagnostics: string,
  expression?: string
): Response {
  return new Response(
    JSON.stringify({
      resourceType: 'OperationOutcome',
      issue: [
        {
          severity: 'error',
          code,
          diagnostics,
          ...(expression ? { expression: [expression] } : {}),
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

describe('Gestão Administrativa de Contas e RBAC (Issue #113 / SEC-02)', () => {
  it('permite ADMINISTRADOR listar, cadastrar e desativar contas com CSRF sem reter senha em claro', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario: 'administrador', papel: 'ADMINISTRADOR' }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'X-XSRF-TOKEN': 'csrf-admin-113',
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

    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'administrador' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-admin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await screen.findByText(/8 conexões ativas/i);

    const menu = within(screen.getByRole('navigation', { name: 'Menu principal' }));
    const botaoContas = menu.getByRole('button', { name: 'Contas' });

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { id: 1, login: 'administrador', papel: 'ADMINISTRADOR', ativo: true },
          { id: 2, login: 'editor', papel: 'EDITOR', ativo: true },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(botaoContas);

    const tabela = await screen.findByRole('table');
    expect(within(tabela).getByText('administrador')).toBeInTheDocument();
    expect(within(tabela).getByText('editor')).toBeInTheDocument();
    expect(within(tabela).getByText('Não é possível desativar a própria conta')).toBeInTheDocument();

    const campoLogin = screen.getByLabelText('Login') as HTMLInputElement;
    const campoSenha = screen.getByLabelText('Senha') as HTMLInputElement;
    const campoPapel = screen.getByLabelText('Papel') as HTMLSelectElement;

    fireEvent.change(campoLogin, { target: { value: 'novo-editor' } });
    fireEvent.change(campoSenha, { target: { value: 'segredo-forte-123' } });
    fireEvent.change(campoPapel, { target: { value: 'EDITOR' } });

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ id: 3, login: 'novo-editor', papel: 'EDITOR', ativo: true }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar conta' }));

    const statusCadastro = await screen.findByRole('status');
    expect(statusCadastro).toHaveTextContent('Conta "novo-editor" (EDITOR) cadastrada com sucesso.');

    const chamadaCadastro = fetchSpy.mock.calls.find(
      ([url, init]) => url === '/api/usuarios' && init?.method === 'POST'
    );
    expect(chamadaCadastro?.[1]).toMatchObject({
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: codificarBasicAuth('administrador', 'senha-admin'),
        'X-XSRF-TOKEN': 'csrf-admin-113',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        login: 'novo-editor',
        senha: 'segredo-forte-123',
        papel: 'EDITOR',
      }),
    });

    // Senha em claro não permanece no formulário nem em storage/DOM após o cadastro
    expect(campoLogin.value).toBe('');
    expect(campoSenha.value).toBe('');
    expect(campoPapel.value).toBe('EDITOR');
    expect(document.body.textContent).not.toContain('segredo-forte-123');
    expect(sessionStorage.getItem('fhirsus_auth_basic_v1')).not.toContain('segredo-forte-123');
    expect(Object.values(sessionStorage).join(' ')).not.toContain('segredo-forte-123');
    expect(Object.values(localStorage).join(' ')).not.toContain('segredo-forte-123');

    // Desativação de conta criada
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ id: 3, login: 'novo-editor', papel: 'EDITOR', ativo: false }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Desativar conta novo-editor' }));

    const statusDesativacao = await screen.findByRole('status');
    expect(statusDesativacao).toHaveTextContent('Conta "novo-editor" desativada com sucesso.');

    const chamadaDesativar = fetchSpy.mock.calls.find(
      ([url, init]) => url === '/api/usuarios/3/desativar' && init?.method === 'PATCH'
    );
    expect(chamadaDesativar?.[1]).toMatchObject({
      method: 'PATCH',
      headers: {
        Authorization: codificarBasicAuth('administrador', 'senha-admin'),
        'X-XSRF-TOKEN': 'csrf-admin-113',
        'X-Requested-With': 'XMLHttpRequest',
      },
    });

    const linhaDesativada = within(screen.getByRole('table'))
      .getByText('novo-editor')
      .closest('tr');
    expect(linhaDesativada).not.toBeNull();
    expect(within(linhaDesativada!).getByText('Inativa')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Desativar conta novo-editor' })
    ).not.toBeInTheDocument();

    // Erro 409 OperationOutcome (login duplicado) é exibido sem ecoar a senha
    fireEvent.change(campoLogin, { target: { value: 'editor' } });
    fireEvent.change(campoSenha, { target: { value: 'outra-senha-123' } });
    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(409, 'duplicate', 'Login já cadastrado.', 'login')
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar conta' }));

    const alertaDuplicado = await screen.findByRole('alert');
    expect(alertaDuplicado).toHaveTextContent('Login já cadastrado.');
    expect(alertaDuplicado).not.toHaveTextContent('outra-senha-123');
  });

  it('oculta gestão de contas para EDITOR na navegação e trata bloqueios 401/403 OperationOutcome', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario: 'editor', papel: 'EDITOR' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'csrf-editor-113' },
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

    const menu = within(screen.getByRole('navigation', { name: 'Menu principal' }));
    expect(menu.queryByRole('button', { name: 'Contas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cadastrar conta' })).not.toBeInTheDocument();

    // Guard defensivo do painel para EDITOR sem acionar API administrativa
    const chamadasAntesDoPainel = fetchSpy.mock.calls.length;
    const { unmount } = render(
      <UsersPanel
        gateway={criarAuthHttpParaTeste()}
        identidade={{ usuario: 'editor', papel: 'EDITOR' }}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Acesso restrito a administradores');
    expect(screen.queryByRole('button', { name: 'Cadastrar conta' })).not.toBeInTheDocument();
    expect(fetchSpy.mock.calls.length).toBe(chamadasAntesDoPainel);
    unmount();

    // Contrato HTTP: EDITOR recebe 403 OperationOutcome nas rotas /api/usuarios
    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(403, 'forbidden', 'Acesso negado')
    );
    await expect(httpAuthApi.listarUsuarios()).rejects.toThrow(AcessoNegadoError);

    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(403, 'forbidden', 'Acesso negado')
    );
    await expect(
      httpAuthApi.cadastrarUsuario({ login: 'x', senha: 'y', papel: 'EDITOR' })
    ).rejects.toThrow(AcessoNegadoError);

    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(403, 'forbidden', 'Você não pode desativar a própria conta.')
    );
    await expect(httpAuthApi.desativarUsuario(1)).rejects.toThrow(
      'Você não pode desativar a própria conta.'
    );

    // Contrato HTTP: 400 OperationOutcome retorna GestaoUsuariosApiError
    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(400, 'invalid', 'Informe um login válido.', 'login')
    );
    await expect(
      httpAuthApi.cadastrarUsuario({ login: 'a:b', senha: '123', papel: 'EDITOR' })
    ).rejects.toThrow(GestaoUsuariosApiError);

    // Contrato HTTP: usuário sem autenticação recebe 401 OperationOutcome
    limparCredencialBasic();
    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(401, 'login', 'Credenciais ausentes ou inválidas')
    );
    await expect(httpAuthApi.listarUsuarios()).rejects.toThrow(NaoAutenticadoError);

    const ultimaChamada = fetchSpy.mock.calls[fetchSpy.mock.calls.length - 1];
    expect(new Headers(ultimaChamada?.[1]?.headers).get('X-Requested-With')).toBe('XMLHttpRequest');
  });

  it('bloqueia acesso após desativação da conta com 401, limpa sessão e impede novo login', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario: 'editor', papel: 'EDITOR' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'csrf-editor-ativo' },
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

    // Conta foi desativada no backend -> próxima operação autenticada recebe 401 OperationOutcome
    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(401, 'login', 'Credenciais ausentes ou inválidas')
    );
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }));

    expect(
      await screen.findByRole('heading', { name: 'Acesso à plataforma' })
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Credenciais ausentes ou inválidas');
    expect(obterCabecalhoAuth()).toBeNull();
    expect(obterTokenCsrf()).toBeNull();

    // Nova tentativa de login com a conta desativada continua rejeitada com 401
    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(401, 'login', 'Credenciais ausentes ou inválidas')
    );
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'editor' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-editor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Credenciais ausentes ou inválidas');
    expect(obterCabecalhoAuth()).toBeNull();
  });

  it('ignora listagem GET /api/usuarios atrasada que resolve após criação ou desativação de conta', async () => {
    definirCredencialBasic(codificarBasicAuth('administrador', 'senha-admin'));
    definirTokenCsrf('csrf-admin-race');

    let resolverListagemInicial!: (res: Response) => void;
    let resolverListagemAtualizar!: (res: Response) => void;

    const listagemInicialPendente = new Promise<Response>((resolve) => {
      resolverListagemInicial = resolve;
    });
    const listagemAtualizarPendente = new Promise<Response>((resolve) => {
      resolverListagemAtualizar = resolve;
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      // 1. GET inicial lento ao montar UsersPanel
      .mockReturnValueOnce(listagemInicialPendente)
      // 2. POST cadastro conclui antes do GET inicial
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 3, login: 'novo-atrasado', papel: 'EDITOR', ativo: true }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        )
      )
      // 3. GET ao clicar Atualizar (ficará pendente durante desativação)
      .mockReturnValueOnce(listagemAtualizarPendente)
      // 4. PATCH desativar conclui antes do GET de Atualizar
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 3, login: 'novo-atrasado', papel: 'EDITOR', ativo: false }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    render(
      <UsersPanel
        gateway={criarAuthHttpParaTeste()}
        identidade={{ usuario: 'administrador', papel: 'ADMINISTRADOR' }}
      />
    );

    expect(screen.getByText('Carregando contas cadastradas...')).toBeInTheDocument();

    // Enquanto o GET inicial ainda está pendente, cadastra uma nova conta
    fireEvent.change(screen.getByLabelText('Login'), { target: { value: 'novo-atrasado' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-segura-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar conta' }));

    const statusCriacao = await screen.findByRole('status');
    expect(statusCriacao).toHaveTextContent('Conta "novo-atrasado" (EDITOR) cadastrada com sucesso.');

    // Agora o GET inicial atrasado resolve com a lista antiga (sem 'novo-atrasado')
    await act(async () => {
      resolverListagemInicial(
        new Response(
          JSON.stringify([
            { id: 1, login: 'administrador', papel: 'ADMINISTRADOR', ativo: true },
            { id: 2, login: 'editor', papel: 'EDITOR', ativo: true },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await Promise.resolve();
    });

    const tabelaPosCriacao = screen.getByRole('table');
    expect(within(tabelaPosCriacao).getByText('novo-atrasado')).toBeInTheDocument();
    expect(within(tabelaPosCriacao).queryByText('editor')).not.toBeInTheDocument();

    // Dispara Atualizar (GET pendente) e, antes de resolver, desativa 'novo-atrasado'
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Desativar conta novo-atrasado' }));

    const statusDesativacao = await screen.findByRole('status');
    expect(statusDesativacao).toHaveTextContent('Conta "novo-atrasado" desativada com sucesso.');

    // GET de Atualizar atrasado resolve trazendo 'novo-atrasado' ainda ativo
    await act(async () => {
      resolverListagemAtualizar(
        new Response(
          JSON.stringify([
            { id: 1, login: 'administrador', papel: 'ADMINISTRADOR', ativo: true },
            { id: 3, login: 'novo-atrasado', papel: 'EDITOR', ativo: true },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await Promise.resolve();
    });

    const linha = within(screen.getByRole('table')).getByText('novo-atrasado').closest('tr');
    expect(linha).not.toBeNull();
    expect(within(linha!).getByText('Inativa')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Desativar conta novo-atrasado' })
    ).not.toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });
});

describe('Auditoria de Transmissões Clínicas (FE-03 / DB-02)', () => {
  it('permite ADMINISTRADOR alternar para Transmissões clínicas (200 com content[]) e trata 403 para EDITOR', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // 1. Login como EDITOR + carga da configuração ativa
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ usuario: 'editor', papel: 'EDITOR' }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'X-XSRF-TOKEN': 'csrf-editor-db02',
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

    // 2. EDITOR abre Auditoria (/api/auditoria -> 403) e alterna para Transmissões clínicas (/api/auditoria/transmissoes -> 403)
    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(403, 'forbidden', 'Acesso negado')
    );
    const menuEditor = within(screen.getByRole('navigation', { name: 'Menu principal' }));
    fireEvent.click(menuEditor.getByRole('button', { name: 'Auditoria' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Acesso negado pelo servidor (HTTP 403)'
    );

    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(403, 'forbidden', 'Acesso negado')
    );
    fireEvent.click(screen.getByRole('button', { name: 'Transmissões clínicas' }));

    const alerta403Transmissoes = await screen.findByRole('alert');
    expect(alerta403Transmissoes).toHaveTextContent('Acesso negado pelo servidor (HTTP 403)');
    expect(alerta403Transmissoes).toHaveTextContent('Acesso negado');
    expect(alerta403Transmissoes).toHaveTextContent('EDITOR');

    const chamadaEditorTransmissoes = fetchSpy.mock.calls.find(
      ([url]) => url === '/api/auditoria/transmissoes?page=0'
    );
    expect(chamadaEditorTransmissoes?.[1]).toMatchObject({
      headers: {
        Authorization: codificarBasicAuth('editor', 'senha-editor'),
        'X-Requested-With': 'XMLHttpRequest',
      },
    });

    // 3. Logout e login como ADMINISTRADOR
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(screen.getByRole('heading', { name: 'Acesso à plataforma' })).toBeInTheDocument();

    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ usuario: 'administrador', papel: 'ADMINISTRADOR' }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'X-XSRF-TOKEN': 'csrf-admin-db02',
            },
          }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 3, conteudo: backendConfigPadraoRaw }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'administrador' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-admin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await screen.findByText(/8 conexões ativas/i);

    // 4. ADMINISTRADOR abre Auditoria (/api/auditoria -> 200) e alterna para Transmissões clínicas (/api/auditoria/transmissoes -> 200)
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            datahora: '2026-12-04T18:00:00',
            versaoAtual: 3,
            versaoAnterior: 2,
            responsavel: 'administrador',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const menuAdmin = within(screen.getByRole('navigation', { name: 'Menu principal' }));
    fireEvent.click(menuAdmin.getByRole('button', { name: 'Auditoria' }));

    await screen.findByText('v3');

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          content: [
            {
              id: '550e8400-e29b-41d4-a716-446655440001',
              ocorridoEm: '2026-12-04T19:10:00Z',
              versaoConfiguracao: 3,
              statusHttp: 200,
              etapaFalha: null,
              codigoFalha: null,
            },
            {
              id: '550e8400-e29b-41d4-a716-446655440002',
              ocorridoEm: '2026-12-04T19:05:00Z',
              versaoConfiguracao: null,
              statusHttp: 504,
              etapaFalha: 'LABORATORIO',
              codigoFalha: 'TIMEOUT_LABORATORIO',
            },
          ],
          page: {
            size: 50,
            number: 0,
            totalElements: 2,
            totalPages: 1,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Transmissões clínicas' }));

    const tabela = await screen.findByRole('table');
    expect(within(tabela).getByText('2026-12-04T19:10:00Z')).toBeInTheDocument();
    expect(
      within(tabela).getByText('550e8400-e29b-41d4-a716-446655440001')
    ).toBeInTheDocument();
    expect(within(tabela).getByText('v3')).toBeInTheDocument();
    expect(within(tabela).getByText('200')).toBeInTheDocument();

    expect(within(tabela).getByText('2026-12-04T19:05:00Z')).toBeInTheDocument();
    expect(
      within(tabela).getByText('550e8400-e29b-41d4-a716-446655440002')
    ).toBeInTheDocument();
    expect(within(tabela).getByText('504')).toBeInTheDocument();
    expect(within(tabela).getByText('LABORATORIO')).toBeInTheDocument();
    expect(within(tabela).getByText('TIMEOUT_LABORATORIO')).toBeInTheDocument();
    expect(screen.getByText('Página 1 de 1 (2 registros)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();

    const chamadasAdminTransmissoes = fetchSpy.mock.calls.filter(
      ([url]) => url === '/api/auditoria/transmissoes?page=0'
    );
    expect(chamadasAdminTransmissoes).toHaveLength(2);
    expect(chamadasAdminTransmissoes[1]?.[1]).toMatchObject({
      headers: {
        Authorization: codificarBasicAuth('administrador', 'senha-admin'),
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
  });

  it('navega entre páginas de /api/auditoria/transmissoes preservando metadados de paginação', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ usuario: 'administrador', papel: 'ADMINISTRADOR' }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'X-XSRF-TOKEN': 'csrf-admin-pag',
            },
          }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ versao: 3, conteudo: backendConfigPadraoRaw }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    render(<App auth={criarAuthHttpParaTeste()} gateway={httpMappingApi} />);

    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'administrador' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-admin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await screen.findByText(/8 conexões ativas/i);

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const menuAdmin = within(screen.getByRole('navigation', { name: 'Menu principal' }));
    fireEvent.click(menuAdmin.getByRole('button', { name: 'Auditoria' }));

    await screen.findByText('Nenhum registro de auditoria encontrado no servidor.');

    // Página 0 (totalPages: 2)
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          content: [
            {
              id: '550e8400-e29b-41d4-a716-446655440010',
              ocorridoEm: '2026-12-04T19:30:00Z',
              versaoConfiguracao: 3,
              statusHttp: 200,
              etapaFalha: null,
              codigoFalha: null,
            },
          ],
          page: {
            size: 50,
            number: 0,
            totalElements: 51,
            totalPages: 2,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Transmissões clínicas' }));

    expect(
      await screen.findByText('550e8400-e29b-41d4-a716-446655440010')
    ).toBeInTheDocument();
    expect(screen.getByText('Página 1 de 2 (51 registros)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeEnabled();

    // Avança para Página 1 (?page=1)
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          content: [
            {
              id: '550e8400-e29b-41d4-a716-446655440011',
              ocorridoEm: '2026-12-04T18:45:00Z',
              versaoConfiguracao: 2,
              statusHttp: 502,
              etapaFalha: 'LABORATORIO',
              codigoFalha: 'LABORATORIO_INDISPONIVEL',
            },
          ],
          page: {
            size: 50,
            number: 1,
            totalElements: 51,
            totalPages: 2,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));

    expect(
      await screen.findByText('550e8400-e29b-41d4-a716-446655440011')
    ).toBeInTheDocument();
    expect(screen.getByText('Página 2 de 2 (51 registros)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();

    // Retorna para Página 0 (?page=0)
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          content: [
            {
              id: '550e8400-e29b-41d4-a716-446655440010',
              ocorridoEm: '2026-12-04T19:30:00Z',
              versaoConfiguracao: 3,
              statusHttp: 200,
              etapaFalha: null,
              codigoFalha: null,
            },
          ],
          page: {
            size: 50,
            number: 0,
            totalElements: 51,
            totalPages: 2,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));

    expect(
      await screen.findByText('550e8400-e29b-41d4-a716-446655440010')
    ).toBeInTheDocument();
    expect(screen.getByText('Página 1 de 2 (51 registros)')).toBeInTheDocument();

    const urlsTransmissoes = fetchSpy.mock.calls
      .map(([url]) => url)
      .filter((url): url is string => typeof url === 'string' && url.includes('/auditoria/transmissoes'));
    expect(urlsTransmissoes).toEqual([
      '/api/auditoria/transmissoes?page=0',
      '/api/auditoria/transmissoes?page=1',
      '/api/auditoria/transmissoes?page=0',
    ]);
  });

  it('valida contrato HTTP de consultarTransmissoes com paginação, 401, 403 e payload inválido', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    definirCredencialBasic(codificarBasicAuth('administrador', 'senha-admin'));
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          content: [
            {
              id: '550e8400-e29b-41d4-a716-446655440099',
              ocorridoEm: '2026-12-04T19:40:00Z',
              versaoConfiguracao: 4,
              statusHttp: 200,
              etapaFalha: null,
              codigoFalha: null,
            },
          ],
          page: {
            size: 25,
            number: 1,
            totalElements: 30,
            totalPages: 2,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const pagina = await httpAuthApi.consultarTransmissoes(1);
    expect(pagina).toEqual({
      content: [
        {
          id: '550e8400-e29b-41d4-a716-446655440099',
          ocorridoEm: '2026-12-04T19:40:00Z',
          versaoConfiguracao: 4,
          statusHttp: 200,
          etapaFalha: null,
          codigoFalha: null,
        },
      ],
      page: {
        size: 25,
        number: 1,
        totalElements: 30,
        totalPages: 2,
      },
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/auditoria/transmissoes?page=1',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: codificarBasicAuth('administrador', 'senha-admin'),
          'X-Requested-With': 'XMLHttpRequest',
        }),
      })
    );

    definirCredencialBasic(codificarBasicAuth('editor', 'senha-editor'));
    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(403, 'forbidden', 'Acesso negado')
    );
    await expect(httpAuthApi.consultarTransmissoes()).rejects.toThrow(AcessoNegadoError);

    fetchSpy.mockResolvedValueOnce(
      respostaOperationOutcome(401, 'login', 'Credenciais ausentes ou inválidas')
    );
    await expect(httpAuthApi.consultarTransmissoes()).rejects.toThrow(NaoAutenticadoError);
    expect(obterCabecalhoAuth()).toBeNull();

    definirCredencialBasic(codificarBasicAuth('administrador', 'senha-admin'));
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ invalido: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    await expect(httpAuthApi.consultarTransmissoes()).rejects.toThrow(
      'Resposta de /api/auditoria/transmissoes fora do contrato esperado.'
    );

    for (const [, init] of fetchSpy.mock.calls) {
      expect(new Headers(init?.headers).get('X-Requested-With')).toBe('XMLHttpRequest');
    }
  });
});
