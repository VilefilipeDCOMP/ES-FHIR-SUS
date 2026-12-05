import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MappingCanvas } from '../components/mapping/MappingCanvas';
import type { RegraCampo } from '../types/domain';
import type { ResultadoAcaoLocal } from '../types/ui';

describe('MappingCanvas', () => {
  it('renderiza regras com destinos repetidos sem emitir aviso de key duplicada', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const regras: RegraCampo[] = [
      {
        caminhoOrigem: 'paciente.nome',
        caminhoDestino: 'Patient.name[0].text',
        tipoConversao: 'DIRETA',
        parametroConversao: null,
        obrigatorio: false,
      },
      {
        caminhoOrigem: 'paciente.nome',
        caminhoDestino: 'Patient.name[0].text',
        tipoConversao: 'DIRETA',
        parametroConversao: null,
        obrigatorio: false,
      },
    ];

    render(
      <MappingCanvas
        recurso="Patient"
        sentido="LEGADO_PARA_FHIR"
        camposLegado={[{ caminho: 'paciente.nome', tipo: 'string', valorExemplo: 'Maria Silva' }]}
        camposFhir={[
          {
            caminho: 'Patient.name[0].text',
            tipo: 'string',
            descricao: 'Nome completo',
          },
        ]}
        regras={regras}
        onCriarConexao={vi.fn()}
        onSelecionarRegra={vi.fn()}
        onAdicionarConstante={vi.fn()}
        onAdicionarCampoLegado={vi.fn((): ResultadoAcaoLocal => ({ ok: true }))}
        onMoverCampoLegado={vi.fn()}
      />
    );

    const keyWarnings = consoleErrorSpy.mock.calls.filter((args) =>
      String(args[0]).includes('same key')
    );
    expect(keyWarnings).toHaveLength(0);
    expect(screen.getAllByText('Patient.name[0].text').length).toBeGreaterThanOrEqual(2);

    consoleErrorSpy.mockRestore();
  });
});
