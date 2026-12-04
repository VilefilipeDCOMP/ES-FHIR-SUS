package br.ufs.fhirsus.map;

import ca.uhn.fhir.context.FhirContext;
import ca.uhn.fhir.context.support.DefaultProfileValidationSupport;
import java.util.List;
import org.hl7.fhir.r4.conformance.ProfileUtilities;
import org.hl7.fhir.r4.model.ElementDefinition;
import org.hl7.fhir.r4.model.StructureDefinition;
import org.hl7.fhir.r4.model.StructureDefinition.StructureDefinitionKind;

final class ValidacaoCaminhosFhir {

    private static final String CANONICA_R4 = "http://hl7.org/fhir/StructureDefinition/";
    private static final DefaultProfileValidationSupport DEFINICOES =
            new DefaultProfileValidationSupport(FhirContext.forR4Cached());

    private ValidacaoCaminhosFhir() {}

    static String erro(String recurso, CaminhoJson caminho) {
        List<CaminhoJson.Segmento> segmentos = caminho.segmentos();
        if (segmentos.isEmpty()) {
            return null;
        }
        StructureDefinition definicao = definicao(recurso);
        if (definicao == null || !definicao.hasSnapshot()) {
            throw new IllegalStateException("StructureDefinition R4 sem snapshot para " + recurso);
        }

        Escopo escopo = Escopo.raiz(definicao);
        for (int i = 0; i < segmentos.size(); i++) {
            var segmento = segmentos.get(i);
            if (segmento.ehIndice()) {
                return erro(recurso, caminho, "o índice precisa seguir um elemento de coleção");
            }

            String nome = segmento.campo();
            if (escopo.recurso() && "resourceType".equals(nome)) {
                // Discriminador do JSON FHIR, ausente no snapshot.
                return i == segmentos.size() - 1 ? null : erro(recurso, caminho, "resourceType é escalar");
            }
            boolean metadados = nome.startsWith("_");
            Campo campo = escopo.buscar(metadados ? nome.substring(1) : nome);
            if (campo == null || (metadados && !campo.aceitaMetadados())) {
                return erro(recurso, caminho, "elemento inexistente: " + nome);
            }

            boolean repetido = !"1".equals(campo.elemento().getMax());
            if (i + 1 < segmentos.size() && segmentos.get(i + 1).ehIndice()) {
                int indice = segmentos.get(++i).indice();
                String max = campo.elemento().getMax();
                if (!repetido || (!"*".equals(max) && indice >= Integer.parseInt(max))) {
                    return erro(recurso, caminho, "índice incompatível com a cardinalidade de " + nome);
                }
            } else if (repetido && i + 1 < segmentos.size()) {
                return erro(recurso, caminho, "informe um índice para acessar os itens de " + nome);
            }

            if (i + 1 < segmentos.size()) {
                escopo = escopo.filho(campo, metadados);
                if (escopo == null) {
                    return erro(recurso, caminho, "o elemento " + nome + " é escalar");
                }
            }
        }
        return null;
    }

    private static String erro(String recurso, CaminhoJson caminho, String detalhe) {
        return "Caminho FHIR R4 '" + caminho.texto() + "' inválido em " + recurso + ". " + detalhe + ".";
    }

    private static StructureDefinition definicao(String tipo) {
        return tipo == null ? null : (StructureDefinition) DEFINICOES.fetchStructureDefinition(CANONICA_R4 + tipo);
    }

    private record Campo(ElementDefinition elemento, String tipo) {
        boolean aceitaMetadados() {
            StructureDefinition definicao = definicao(tipo);
            return definicao != null && definicao.getKind() == StructureDefinitionKind.PRIMITIVETYPE
                    && !"xhtml".equals(tipo);
        }
    }

    private record Escopo(StructureDefinition definicao, List<ElementDefinition> filhos, boolean recurso) {

        static Escopo raiz(StructureDefinition definicao) {
            var raiz = definicao.getSnapshot().getElementFirstRep();
            return new Escopo(definicao, ProfileUtilities.getChildMap(definicao, raiz),
                    definicao.getKind() == StructureDefinitionKind.RESOURCE);
        }

        Campo buscar(String nome) {
            for (var elemento : filhos) {
                if ("0".equals(elemento.getMax())) {
                    continue;
                }
                String propriedade = elemento.getName();
                if (propriedade.equals(nome)) {
                    String tipo = elemento.hasType() ? elemento.getTypeFirstRep().getWorkingCode() : null;
                    return new Campo(elemento, tipo);
                }
                if (propriedade.endsWith("[x]")) {
                    String prefixo = propriedade.substring(0, propriedade.length() - 3);
                    for (var escolha : elemento.getType()) {
                        String tipo = escolha.getWorkingCode();
                        String sufixo = Character.toUpperCase(tipo.charAt(0)) + tipo.substring(1);
                        if (nome.equals(prefixo + sufixo)) {
                            return new Campo(elemento, tipo);
                        }
                    }
                }
            }
            return null;
        }

        Escopo filho(Campo campo, boolean metadados) {
            if (metadados) {
                return raiz(ValidacaoCaminhosFhir.definicao("Element"));
            }
            // O snapshot do recurso contém os filhos de BackboneElement e resolve contentReference.
            List<ElementDefinition> elementos = ProfileUtilities.getChildMap(definicao, campo.elemento());
            if (!elementos.isEmpty()) {
                return new Escopo(definicao, elementos, false);
            }
            StructureDefinition tipo = ValidacaoCaminhosFhir.definicao(campo.tipo());
            if (tipo == null || tipo.getKind() == StructureDefinitionKind.PRIMITIVETYPE) {
                return null;
            }
            return raiz(tipo);
        }
    }
}
