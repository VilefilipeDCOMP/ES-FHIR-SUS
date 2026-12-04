package br.ufs.fhirsus.seguranca;

import br.ufs.fhirsus.config.entity.PapelUsuario;
import br.ufs.fhirsus.dto.fhir.OperationOutcomeDto;
import br.ufs.fhirsus.seguranca.GestaoUsuariosService.ResumoUsuario;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/usuarios")
class GestaoUsuariosController {

    private static final MediaType FHIR_JSON = MediaType.parseMediaType("application/fhir+json");

    private final GestaoUsuariosService gestao;

    GestaoUsuariosController(GestaoUsuariosService gestao) {
        this.gestao = gestao;
    }

    @GetMapping
    List<ResumoUsuario> listar() {
        return gestao.listar();
    }

    @PostMapping
    ResponseEntity<ResumoUsuario> cadastrar(@RequestBody Cadastro cadastro) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(gestao.cadastrar(cadastro.login(), cadastro.senha(), cadastro.papel()));
    }

    @PatchMapping("/{id}/desativar")
    ResumoUsuario desativar(@PathVariable long id, Authentication autenticacao) {
        return gestao.desativar(id, autenticacao.getName());
    }

    @ExceptionHandler(GestaoUsuariosException.class)
    ResponseEntity<OperationOutcomeDto> tratarFalha(GestaoUsuariosException falha) {
        String mensagem = falha.getMessage();
        String campo = falha.campo();
        return switch (falha.motivo()) {
            case DADOS_INVALIDOS -> erro(HttpStatus.BAD_REQUEST, "invalid", mensagem, campo);
            case LOGIN_EM_USO -> erro(HttpStatus.CONFLICT, "duplicate", mensagem, campo);
            case USUARIO_INEXISTENTE -> erro(HttpStatus.NOT_FOUND, "not-found", mensagem, campo);
            case ACESSO_NEGADO -> erro(HttpStatus.FORBIDDEN, "forbidden", mensagem, campo);
        };
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<OperationOutcomeDto> tratarCorpoInvalido() {
        return erro(HttpStatus.BAD_REQUEST, "invalid", "Informe login, senha e papel em um corpo JSON válido.", null);
    }

    private static ResponseEntity<OperationOutcomeDto> erro(HttpStatus status, String codigo,
                                                            String mensagem, String campo) {
        return ResponseEntity.status(status).contentType(FHIR_JSON)
                .body(OperationOutcomeDto.of("error", codigo, mensagem, campo));
    }

    record Cadastro(String login, @JsonProperty(access = JsonProperty.Access.WRITE_ONLY) String senha,
                    PapelUsuario papel) {}
}
