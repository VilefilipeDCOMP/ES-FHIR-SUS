package br.ufs.fhirsus.config.repository;

import br.ufs.fhirsus.config.entity.ConfigVersaoEntity;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface ConfigVersaoRepository extends JpaRepository<ConfigVersaoEntity, Long> {

    record VersaoAtiva(Long id, Integer versao, String conteudo) {}

    @Query(value = "select id from config_ativacao where id = 1 for update", nativeQuery = true)
    int bloquearAtivacao();

    @Query("""
            select new br.ufs.fhirsus.config.repository.ConfigVersaoRepository$VersaoAtiva(
                c.id, c.versao,
                case when c.id = :idEmCache and c.versao = :versaoEmCache then null else c.conteudo end)
            from ConfigVersaoEntity c where c.ativa = true
            """)
    Optional<VersaoAtiva> findVersaoAtiva(Long idEmCache, Integer versaoEmCache);

    Optional<ConfigVersaoEntity> findByAtivaTrue();

    Optional<ConfigVersaoEntity> findByVersao(int versao);

    List<ConfigVersaoEntity> findAllByOrderByVersaoDesc();

    @Query("select coalesce(max(c.versao), 0) from ConfigVersaoEntity c")
    int maiorVersao();
}
