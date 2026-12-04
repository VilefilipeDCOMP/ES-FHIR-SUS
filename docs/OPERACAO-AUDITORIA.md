# Operação da auditoria no PostgreSQL

## Funções e permissões

Use contas distintas para migração, execução do gateway e descarte. A conta de migração é dona das tabelas e funções. As outras contas devem ter acesso ao banco sem privilégios administrativos, propriedade de objetos ou associação à conta de migração.

No primeiro uso da migração V5, informe em `AUDITORIA_FUSO_ORIGEM` o fuso dos registros de mapeamento existentes. O padrão do projeto é `America/Maceio`. Mantenha o valor nas execuções seguintes do Flyway para a mesma base. Se a base reunir registros de fusos diferentes, identifique e normalize esses registros antes da migração. A V5 converte as datas antigas para UTC e novos registros usam UTC.

Após aplicar as migrações com a conta proprietária, configure as permissões das duas contas operacionais. Neste exemplo, `fhirsus_migracao` é o serviço do `psql` configurado para a conexão dessa conta.

```bash
psql "service=fhirsus_migracao" \
  --set=gateway_role=fhirsus_gateway \
  --set=descarte_role=fhirsus_descarte \
  --file=fhirsus/ops/postgresql/auditoria-permissoes.sql
```

Use `DB_USER` e `DB_PASSWORD` para a conta do gateway. Para executar o Flyway na subida com outra conta, configure `SPRING_FLYWAY_URL`, `SPRING_FLYWAY_USER` e `SPRING_FLYWAY_PASSWORD`. Mantenha as senhas fora do repositório. Contas operacionais com privilégios já concedidos por outros papéis devem ter esses privilégios revogados antes do uso.

O gateway pode inserir e consultar os eventos. A função de conclusão fecha uma tentativa pendente uma única vez. O PostgreSQL rejeita alterações do histórico e exclusões durante a retenção nas contas operacionais. A conta proprietária e o superusuário ficam reservados à manutenção do banco.

## Retenção

Habilite `FHIRSUS_AUDITORIA_DESCARTE_HABILITADO=true` na instância responsável pelo agendamento. Configure `AUDITORIA_DESCARTE_DB_URL`, `AUDITORIA_DESCARTE_DB_USER` e `AUDITORIA_DESCARTE_DB_PASSWORD` com a conexão da conta de descarte. O padrão é executar diariamente às 03h15 UTC. Use `FHIRSUS_AUDITORIA_DESCARTE_CRON` para mudar o horário.

A rotina remove eventos com mais de 90 dias na trilha de transmissões e mais de 180 dias na trilha de mapeamento. A mesma transação grava data, conta executora e totais em `auditoria_descarte`. As versões de configuração ficam preservadas. Após restaurar um backup, aplique a rotina antes de liberar a consulta.

## Proteção de transporte e armazenamento

Em rede, configure HTTPS no gateway e no laboratório com certificados verificados pelo cliente. Para o PostgreSQL, use uma URL JDBC com `sslmode=verify-full` e a autoridade certificadora do banco, tanto no gateway quanto no Flyway e no descarte. Configure o banco para aceitar essas contas somente em conexões TLS. [Configuração de TLS no pgJDBC](https://jdbc.postgresql.org/documentation/ssl/)

A criptografia em repouso exige volume e backups criptografados, com chaves fora do repositório e acesso restrito. A persistência do Bundle FHIR depende da validação dessas proteções no ambiente. Use dados sintéticos neste recorte.
