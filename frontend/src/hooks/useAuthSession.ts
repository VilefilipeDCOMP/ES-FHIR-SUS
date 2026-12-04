import { useCallback, useEffect, useState } from 'react';
import type { IdentidadeUsuario } from '../types/ui';
import {
  AcessoNegadoError,
  authGateway,
  inscreverSessaoInvalida,
  NaoAutenticadoError,
  obterCabecalhoAuth,
  type AuthGateway,
} from '../services/authApi';

export type StatusSessao =
  | 'MODO_DEMO'
  | 'VERIFICANDO'
  | 'DESAUTENTICADO'
  | 'AUTENTICADO';

export function useAuthSession(gateway: AuthGateway = authGateway) {
  const [statusSessao, setStatusSessao] = useState<StatusSessao>(() => {
    if (!gateway.modoAutenticacaoAtivo) return 'MODO_DEMO';
    return obterCabecalhoAuth() ? 'VERIFICANDO' : 'DESAUTENTICADO';
  });
  const [identidade, setIdentidade] = useState<IdentidadeUsuario | null>(null);
  const [autenticando, setAutenticando] = useState(false);
  const [erroAuth, setErroAuth] = useState<string | null>(null);

  useEffect(() => {
    if (!gateway.modoAutenticacaoAtivo) {
      setStatusSessao('MODO_DEMO');
      setIdentidade(null);
      setErroAuth(null);
      return;
    }

    const cancelarInscricao = inscreverSessaoInvalida((motivo) => {
      setIdentidade(null);
      setStatusSessao('DESAUTENTICADO');
      setErroAuth(motivo);
    });

    if (!obterCabecalhoAuth()) {
      setStatusSessao('DESAUTENTICADO');
      return cancelarInscricao;
    }

    let montado = true;
    setStatusSessao('VERIFICANDO');
    gateway
      .restaurarSessao()
      .then((usuarioRestaurado) => {
        if (!montado) return;
        if (usuarioRestaurado) {
          setIdentidade(usuarioRestaurado);
          setStatusSessao('AUTENTICADO');
          setErroAuth(null);
        } else {
          setIdentidade(null);
          setStatusSessao('DESAUTENTICADO');
        }
      })
      .catch(() => {
        if (!montado) return;
        setIdentidade(null);
        setStatusSessao('DESAUTENTICADO');
        setErroAuth('Não foi possível conectar ao servidor para validar a sessão.');
      });

    return () => {
      montado = false;
      cancelarInscricao();
    };
  }, [gateway]);

  const entrar = useCallback(
    async (usuario: string, senha: string): Promise<boolean> => {
      if (!usuario.trim() || !senha) {
        setErroAuth('Informe usuário e senha.');
        return false;
      }

      setAutenticando(true);
      setErroAuth(null);
      try {
        const autenticado = await gateway.autenticar(usuario, senha);
        setIdentidade(autenticado);
        setStatusSessao('AUTENTICADO');
        return true;
      } catch (err: unknown) {
        if (err instanceof NaoAutenticadoError || err instanceof AcessoNegadoError) {
          setErroAuth(err.message);
        } else {
          setErroAuth('Falha de comunicação com o servidor ao autenticar.');
        }
        setIdentidade(null);
        setStatusSessao('DESAUTENTICADO');
        return false;
      } finally {
        setAutenticando(false);
      }
    },
    [gateway]
  );

  const sair = useCallback(() => {
    gateway.sair();
    setIdentidade(null);
    setErroAuth(null);
    setStatusSessao(gateway.modoAutenticacaoAtivo ? 'DESAUTENTICADO' : 'MODO_DEMO');
  }, [gateway]);

  const limparErroAuth = useCallback(() => {
    setErroAuth(null);
  }, []);

  return {
    statusSessao,
    identidade,
    autenticando,
    erroAuth,
    entrar,
    sair,
    limparErroAuth,
  };
}
