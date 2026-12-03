package br.ufs.fhirsus.seguranca;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AuthController {

    @GetMapping("/api/auth/me")
    ResponseEntity<UsuarioAtual> usuarioAtual(Authentication autenticacao,
                                              @RequestAttribute("_csrf") CsrfToken csrf) {
        String papel = autenticacao.getAuthorities().iterator().next().getAuthority();
        return ResponseEntity.ok()
                .header(csrf.getHeaderName(), csrf.getToken())
                .body(new UsuarioAtual(autenticacao.getName(), papel));
    }

    record UsuarioAtual(String usuario, String papel) {}
}
