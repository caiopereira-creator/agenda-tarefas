#!/usr/bin/env bash
# Testa as funções do banco como o app as usa (papel anon). Precisa de PGHOST/PGPORT/PGUSER de um Postgres de teste.
set -u
falhas=0
q() { psql -qAt -c "set role anon" -c "$1" 2>&1; }
confere() { # nome, esperado (regex), obtido
  if [[ "$3" =~ $2 ]]; then echo "ok   $1"; else echo "ERRO $1: esperado /$2/, veio: $3"; falhas=$((falhas+1)); fi; }
psql -qAt -c "truncate public.tarefas_contas, public.tarefas_tentativas cascade" >/dev/null
confere "sem conta ainda" '"tem_conta": false' "$(q "select public.tarefas_situacao()")"
confere "recusa senha curta" 'senha_invalida' "$(q "select public.tarefas_criar_acesso('caio','1234567')")"
confere "recusa usuario curto" 'usuario_invalido' "$(q "select public.tarefas_criar_acesso(' a ','12345678')")"
r=$(q "select public.tarefas_criar_acesso(' Caio ','senha-teste')"); T1=$(sed -E 's/.*"token": "([0-9a-f]+)".*/\1/' <<<"$r")
confere "cria o acesso" '"usuario": "caio"' "$r"; confere "token de 64 digitos" '^[0-9a-f]{64}$' "$T1"
confere "segundo acesso recusado" 'ja_existe' "$(q "select public.tarefas_criar_acesso('outro','senha-teste')")"
confere "tem conta" '"tem_conta": true' "$(q "select public.tarefas_situacao()")"
confere "senha errada" 'acesso_negado' "$(q "select public.tarefas_entrar('caio','errada00')")"
confere "usuario desconhecido" 'acesso_negado' "$(q "select public.tarefas_entrar('joao','errada00')")"
r=$(q "select public.tarefas_entrar('CAIO','senha-teste')"); T2=$(sed -E 's/.*"token": "([0-9a-f]+)".*/\1/' <<<"$r")
confere "entra com maiusculas" '"token"' "$r"
confere "sessao invalida" 'sessao_invalida' "$(q "select public.tarefas_sincronizar('abc',0,'[]')")"
confere "token nulo" 'sessao_invalida' "$(q "select public.tarefas_sincronizar(null,0,'[]')")"
confere "primeira sincronizacao vazia" '"registros": \[\]' "$(q "select public.tarefas_sincronizar('$T1',0,'[]')")"
r=$(q "select public.tarefas_sincronizar('$T1',0,'[{\"id\":\"a\",\"dados\":{\"t\":1},\"em\":100},{\"id\":\"a\",\"dados\":{\"t\":2},\"em\":200},{\"id\":\"b\",\"dados\":{\"t\":9},\"em\":100}]')")
confere "envia dois, repetido fica o mais novo" '"t": 2' "$r"; C1=$(sed -E 's/.*"cursor": ([0-9]+).*/\1/' <<<"$r")
r=$(q "select public.tarefas_sincronizar('$T2',0,'[]')"); confere "outro aparelho recebe" '"id": "a".*"id": "b"|"id": "b".*"id": "a"' "$r"
r=$(q "select public.tarefas_sincronizar('$T2',$C1,'[{\"id\":\"a\",\"dados\":{\"t\":0},\"em\":150}]')")
confere "mudanca velha nao vence" '"registros": \[\]' "$r"
r=$(q "select public.tarefas_sincronizar('$T2',$C1,'[{\"id\":\"a\",\"dados\":{\"t\":3},\"em\":300}]')")
confere "mudanca nova vence" '"t": 3' "$r"
r=$(q "select public.tarefas_sincronizar('$T1',$C1,'[]')"); confere "aparelho 1 recebe so o que mudou" '"t": 3' "$r"
[[ "$r" == *'"id": "b"'* ]] && { echo "ERRO veio registro que nao mudou"; falhas=$((falhas+1)); }
confere "ignora registro malformado" '"registros": \[\]' "$(q "select public.tarefas_sincronizar('$T1',999999,'[{\"id\":\"\",\"dados\":{},\"em\":1},{\"id\":\"x\",\"dados\":[],\"em\":1},{\"x\":1}]')")"
confere "mudancas nao-lista" 'pedido_invalido' "$(q "select public.tarefas_sincronizar('$T1',0,'{}')")"
confere "sair" '"ok": true' "$(q "select public.tarefas_sair('$T2')")"
confere "sessao encerrada" 'sessao_invalida' "$(q "select public.tarefas_sincronizar('$T2',0,'[]')")"
for t in contas sessoes tentativas registros; do confere "anon nao le tarefas_$t" 'permission denied' "$(q "select * from public.tarefas_$t")"; done
psql -qAt -c "delete from public.tarefas_tentativas" >/dev/null
for i in $(seq 10); do q "select public.tarefas_entrar('caio','errada00')" >/dev/null; done
confere "bloqueia depois de 10 erros" 'muitas_tentativas' "$(q "select public.tarefas_entrar('caio','senha-teste')")"
confere "sessao antiga continua valendo" '"cursor"' "$(q "select public.tarefas_sincronizar('$T1',0,'[]')")"
echo; [[ $falhas == 0 ]] && echo "BANCO: tudo certo" || { echo "BANCO: $falhas falha(s)"; exit 1; }
