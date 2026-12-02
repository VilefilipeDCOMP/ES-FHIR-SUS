package br.ufs.fhirsus.seguranca;

import br.ufs.fhirsus.config.entity.PapelUsuario;
import br.ufs.fhirsus.config.entity.UsuarioEntity;
import br.ufs.fhirsus.config.repository.UsuarioRepository;
import java.util.List;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.env.Environment;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

@Component
class CargaUsuariosDemo implements ApplicationRunner {

    private static final String ADMINISTRADOR = "administrador";
    private static final String EDITOR = "editor";

    private final UsuarioRepository usuarios;
    private final PasswordEncoder encoder;
    private final Environment ambiente;
    private final TransactionTemplate transacao;

    CargaUsuariosDemo(UsuarioRepository usuarios, PasswordEncoder encoder,
                      Environment ambiente, TransactionTemplate transacao) {
        this.usuarios = usuarios;
        this.encoder = encoder;
        this.ambiente = ambiente;
        this.transacao = transacao;
    }

    @Override
    public void run(ApplicationArguments args) {
        String senhaAdministrador = ambiente.getProperty("FHIRSUS_DEMO_ADMIN_PASSWORD");
        String senhaEditor = ambiente.getProperty("FHIRSUS_DEMO_EDITOR_PASSWORD");
        if (!StringUtils.hasText(senhaAdministrador) || !StringUtils.hasText(senhaEditor)) {
            return;
        }
        try {
            transacao.executeWithoutResult(status -> {
                if (usuarios.count() == 0) {
                    usuarios.saveAll(List.of(
                            new UsuarioEntity(ADMINISTRADOR, encoder.encode(senhaAdministrador),
                                    PapelUsuario.ADMINISTRADOR, true),
                            new UsuarioEntity(EDITOR, encoder.encode(senhaEditor), PapelUsuario.EDITOR, true)));
                }
            });
        } catch (DataIntegrityViolationException erro) {
            // Outra instância pode ter criado as duas contas enquanto esta iniciava.
            if (!usuarios.existsByLogin(ADMINISTRADOR) || !usuarios.existsByLogin(EDITOR)) {
                throw erro;
            }
        }
    }
}
