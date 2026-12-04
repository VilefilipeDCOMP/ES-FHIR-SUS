package br.ufs.fhirsus.config.repository;

import br.ufs.fhirsus.config.entity.UsuarioEntity;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UsuarioRepository extends JpaRepository<UsuarioEntity, Long> {

    Optional<UsuarioEntity> findByLogin(String login);

    boolean existsByLogin(String login);

    List<UsuarioEntity> findAllByOrderByLoginAsc();

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select u from UsuarioEntity u
            where u.id = :id or u.login = :administrador
            order by u.id
            """)
    List<UsuarioEntity> bloquearContasParaDesativacao(@Param("id") long id,
                                                       @Param("administrador") String administrador);
}
