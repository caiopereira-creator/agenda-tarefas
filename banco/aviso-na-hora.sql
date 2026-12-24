-- Aviso na hora: quando um aparelho muda alguma coisa, os outros são chamados para buscar.
-- Quem chama é a função tarefas-avisar (pasta ao lado), pelo serviço de avisos do Google. Pelo aviso não passa nenhuma tarefa.

-- O endereço que o Google deu para este celular.
alter table public.tarefas_sessoes add column aviso text;

-- A chave que assina os avisos. Uma linha só, criada pela própria função na primeira vez; nunca sai do banco.
create table public.tarefas_chave (
  unica boolean primary key default true check (unica),
  publica text not null,
  privada jsonb not null,
  criado_em timestamptz not null default now()
);
alter table public.tarefas_chave enable row level security;
revoke all on public.tarefas_chave from anon, authenticated;

-- O celular diz onde quer ser avisado. Só vale endereço do Google: o servidor não pode ser usado para chamar outro lugar.
create function public.tarefas_avisar_em(p_token text, p_endereco text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_endereco is null or length(p_endereco) > 700 or p_endereco !~ '^https://fcm\.googleapis\.com/fcm/send/[A-Za-z0-9_:%.-]+$' then
    return jsonb_build_object('erro', 'pedido_invalido');
  end if;
  update public.tarefas_sessoes set aviso = p_endereco
    where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if not found then
    return jsonb_build_object('erro', 'sessao_invalida');
  end if;
  -- O mesmo celular pode ter entrado mais de uma vez: um endereço, um aviso.
  update public.tarefas_sessoes set aviso = null
    where aviso = p_endereco and token_hash <> encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  return jsonb_build_object('ok', true);
end;
$$;

-- Daqui para baixo, só a função tarefas-avisar usa.

create function public.tarefas_quem_avisar(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(outra.aviso), '[]'::jsonb)
    from public.tarefas_sessoes eu
    join public.tarefas_sessoes outra on outra.conta = eu.conta and outra.token_hash <> eu.token_hash
    where eu.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and outra.aviso is not null;
$$;

-- O Google respondeu que o endereço não existe mais.
create function public.tarefas_aviso_morto(p_endereco text) returns void
language sql security definer set search_path = '' as $$
  update public.tarefas_sessoes set aviso = null where aviso = p_endereco;
$$;

-- Devolve a chave. Se ainda não existe, guarda a que veio.
create function public.tarefas_chave_do_aviso(p_publica text default null, p_privada jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_publica is not null and p_privada is not null then
    insert into public.tarefas_chave (publica, privada) values (p_publica, p_privada) on conflict do nothing;
  end if;
  return (select jsonb_build_object('publica', publica, 'privada', privada) from public.tarefas_chave);
end;
$$;

revoke execute on function public.tarefas_avisar_em(text, text), public.tarefas_quem_avisar(text),
  public.tarefas_aviso_morto(text), public.tarefas_chave_do_aviso(text, jsonb) from public, anon, authenticated;
grant execute on function public.tarefas_avisar_em(text, text) to anon;
grant execute on function public.tarefas_quem_avisar(text), public.tarefas_aviso_morto(text),
  public.tarefas_chave_do_aviso(text, jsonb) to service_role;

-- A mesma de tarefas.sql, que agora também diz se o endereço deste aparelho ainda vale. Se não vale, o celular pede outro.
create or replace function public.tarefas_sincronizar(p_token text, p_cursor bigint, p_mudancas jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hash text := encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  v_conta uuid;
  v_cursor bigint;
  v_registros jsonb;
  v_aviso boolean;
begin
  select conta, aviso is not null into v_conta, v_aviso from public.tarefas_sessoes where token_hash = v_hash;
  if v_conta is null then
    return jsonb_build_object('erro', 'sessao_invalida');
  end if;
  if jsonb_typeof(p_mudancas) is distinct from 'array' then
    return jsonb_build_object('erro', 'pedido_invalido');
  end if;
  if jsonb_array_length(p_mudancas) > 500 or octet_length(p_mudancas::text) > 2000000 then
    return jsonb_build_object('erro', 'pedido_invalido');
  end if;

  -- Uma sincronização por vez na conta: sem isso, um aparelho poderia pular uma mudança do outro.
  perform pg_advisory_xact_lock(hashtextextended(v_conta::text, 0));
  update public.tarefas_sessoes set usado_em = now()
    where token_hash = v_hash and usado_em < now() - interval '1 hour';

  insert into public.tarefas_registros as r (conta, id, dados, em)
    select distinct on (m ->> 'id') v_conta, m ->> 'id', m -> 'dados', (m ->> 'em')::bigint
    from jsonb_array_elements(p_mudancas) as m
    where length(m ->> 'id') between 1 and 80
      and jsonb_typeof(m -> 'dados') = 'object'
      and jsonb_typeof(m -> 'em') = 'number'
    order by m ->> 'id', (m ->> 'em')::bigint desc
  on conflict (conta, id) do update
    set dados = excluded.dados, em = excluded.em, ordem = nextval('public.tarefas_ordem_seq')
    where excluded.em > r.em;

  select coalesce(max(ordem), coalesce(p_cursor, 0)),
         coalesce(jsonb_agg(jsonb_build_object('id', id, 'dados', dados, 'em', em) order by ordem), '[]'::jsonb)
    into v_cursor, v_registros
    from public.tarefas_registros
    where conta = v_conta and ordem > coalesce(p_cursor, 0);
  return jsonb_build_object('cursor', v_cursor, 'registros', v_registros, 'aviso', v_aviso);
end;
$$;
