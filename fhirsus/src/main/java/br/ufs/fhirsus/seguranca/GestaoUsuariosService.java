package br.ufs.fhirsus.seguranca;

import br.ufs.fhirsus.config.entity.PapelUsuario;
import br.ufs.fhirsus.config.entity.UsuarioEntity;
import br.ufs.fhirsus.config.repository.UsuarioRepository;
import br.ufs.fhirsus.seguranca.GestaoUsuariosException.Motivo;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.util.List;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class GestaoUsuariosService {

    private static final int TAMANHO_MAXIMO_LOGIN = 100;
    private static final int TAMANHO_MAXIMO_SENHA_BCRYPT = 72;
    private static final String VIOLACAO_UNICIDADE = "23505";

    private final UsuarioRepository usuarios;
    private final PasswordEncoder encoder;

    GestaoUsuariosService(UsuarioRepository usuarios, PasswordEncoder encoder) {
        this.usuarios = usuarios;
        this.encoder = encoder;
    }

    @Transactional(readOnly = true)
    public List<ResumoUsuario> listar() {
        return usuarios.findAllByOrderByLoginAsc().stream().map(ResumoUsuario::new).toList();
    }

    @Transactional
    public ResumoUsuario cadastrar(String login, String senha, PapelUsuario papel) {
        validarCadastro(login, senha, papel);
        var conta = new UsuarioEntity(login, encoder.encode(senha), papel, true);
        try {
            return new ResumoUsuario(usuarios.saveAndFlush(conta));
        } catch (DataIntegrityViolationException falha) {
            if (falha.getMostSpecificCause() instanceof SQLException sql
                    && VIOLACAO_UNICIDADE.equals(sql.getSQLState())) {
                throw new GestaoUsuariosException(Motivo.LOGIN_EM_USO, "Login já cadastrado.", "login");
            }
            throw falha;
        }
    }

    @Transactional
    public ResumoUsuario desativar(long id, String loginAdministrador) {
        List<UsuarioEntity> contas = usuarios.bloquearContasParaDesativacao(id, loginAdministrador);
        var administrador = contas.stream()
                .filter(conta -> conta.getLogin().equals(loginAdministrador) && conta.isAtivo()
                        && conta.getPapel() == PapelUsuario.ADMINISTRADOR)
                .findFirst()
                .orElseThrow(() -> new GestaoUsuariosException(Motivo.ACESSO_NEGADO, "Acesso negado.", null));
        if (administrador.getId() == id) {
            throw new GestaoUsuariosException(Motivo.ACESSO_NEGADO, "Você não pode desativar a própria conta.", null);
        }

        var alvo = contas.stream().filter(conta -> conta.getId() == id)
                .findFirst()
                .orElseThrow(() -> new GestaoUsuariosException(
                        Motivo.USUARIO_INEXISTENTE, "Usuário não encontrado.", "id"));
        alvo.desativar();
        return new ResumoUsuario(alvo);
    }

    private static void validarCadastro(String login, String senha, PapelUsuario papel) {
        if (login == null || login.isBlank() || !login.equals(login.strip())
                || login.codePointCount(0, login.length()) > TAMANHO_MAXIMO_LOGIN
                || login.indexOf(':') >= 0 || login.codePoints().anyMatch(Character::isISOControl)) {
            throw new GestaoUsuariosException(Motivo.DADOS_INVALIDOS, "Informe um login válido.", "login");
        }
        if (senha == null || senha.isBlank()
                || senha.getBytes(StandardCharsets.UTF_8).length > TAMANHO_MAXIMO_SENHA_BCRYPT) {
            throw new GestaoUsuariosException(Motivo.DADOS_INVALIDOS,
                    "Informe uma senha não vazia de até 72 bytes em UTF-8.", "senha");
        }
        if (papel == null) {
            throw new GestaoUsuariosException(Motivo.DADOS_INVALIDOS, "Informe o papel do usuário.", "papel");
        }
    }

    record ResumoUsuario(Long id, String login, PapelUsuario papel, boolean ativo) {
        ResumoUsuario(UsuarioEntity conta) {
            this(conta.getId(), conta.getLogin(), conta.getPapel(), conta.isAtivo());
        }
    }
}
