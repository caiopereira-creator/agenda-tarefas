-- Banco do app "Minhas Tarefas".
-- Tudo começa com tarefas_ para não se misturar com as tabelas do Feedback, que usa o mesmo projeto.
-- Ninguém lê as tabelas direto: o app só chama as funções abaixo, que conferem a senha ou a sessão.

create table public.tarefas_contas (
  id uuid primary key default gen_random_uuid(),
  usuario text not null unique,
  senha_hash text not null,
  criado_em timestamptz not null default now()
);

create table public.tarefas_sessoes (
  token_hash text primary key,
  conta uuid not null references public.tarefas_contas (id) on delete cascade,
  criado_em timestamptz not null default now(),
  usado_em timestamptz not null default now()
);
create index tarefas_sessoes_conta on public.tarefas_sessoes (conta);

create table public.tarefas_tentativas (
  id bigint generated always as identity primary key,
  usuario text not null,
  em timestamptz not null default now()
);
create index tarefas_tentativas_usuario on public.tarefas_tentativas (usuario, em);

create sequence public.tarefas_ordem_seq;

create table public.tarefas_registros (
  conta uuid not null references public.tarefas_contas (id) on delete cascade,
  id text not null,
  dados jsonb not null,
  em bigint not null,                                             -- hora da mudança no aparelho (ms)
  ordem bigint not null default nextval('public.tarefas_ordem_seq'), -- ordem de chegada no banco
  primary key (conta, id)
);
create index tarefas_registros_ordem on public.tarefas_registros (conta, ordem);

alter table public.tarefas_contas enable row level security;
alter table public.tarefas_sessoes enable row level security;
alter table public.tarefas_tentativas enable row level security;
alter table public.tarefas_registros enable row level security;
revoke all on public.tarefas_contas, public.tarefas_sessoes, public.tarefas_tentativas, public.tarefas_registros from anon, authenticated;
revoke all on sequence public.tarefas_ordem_seq from anon, authenticated;

-- Diz só se o acesso já foi criado, para o app mostrar "Criar acesso" ou "Entrar".
create function public.tarefas_situacao() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('tem_conta', exists (select 1 from public.tarefas_contas));
$$;

-- Só funciona uma vez: depois que o dono cria o acesso, ninguém mais consegue criar outro.
create function public.tarefas_criar_acesso(p_usuario text, p_senha text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario text := lower(btrim(coalesce(p_usuario, '')));
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_conta uuid;
begin
  if length(v_usuario) not between 3 and 60 then
    return jsonb_build_object('erro', 'usuario_invalido');
  end if;
  if length(coalesce(p_senha, '')) < 8 or octet_length(p_senha) > 72 then
    return jsonb_build_object('erro', 'senha_invalida');
  end if;
  lock table public.tarefas_contas in exclusive mode;
  if exists (select 1 from public.tarefas_contas) then
    return jsonb_build_object('erro', 'ja_existe');
  end if;
  insert into public.tarefas_contas (usuario, senha_hash)
    values (v_usuario, extensions.crypt(p_senha, extensions.gen_salt('bf', 10)))
    returning id into v_conta;
  insert into public.tarefas_sessoes (token_hash, conta)
    values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_conta);
  return jsonb_build_object('token', v_token, 'usuario', v_usuario);
end;
$$;

-- Dez senhas erradas em 15 minutos bloqueiam novas entradas por esse tempo.
create function public.tarefas_entrar(p_usuario text, p_senha text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario text := lower(btrim(coalesce(p_usuario, '')));
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_conta uuid;
  v_hash text;
begin
  select id, senha_hash into v_conta, v_hash from public.tarefas_contas where usuario = v_usuario;
  if v_conta is null then
    return jsonb_build_object('erro', 'acesso_negado');
  end if;
  delete from public.tarefas_tentativas where em < now() - interval '1 day';
  if (select count(*) from public.tarefas_tentativas
      where usuario = v_usuario and em > now() - interval '15 minutes') >= 10 then
    return jsonb_build_object('erro', 'muitas_tentativas');
  end if;
  if octet_length(coalesce(p_senha, '')) > 72
     or extensions.crypt(coalesce(p_senha, ''), v_hash) <> v_hash then
    insert into public.tarefas_tentativas (usuario) values (v_usuario);
    return jsonb_build_object('erro', 'acesso_negado');
  end if;
  delete from public.tarefas_tentativas where usuario = v_usuario;
  insert into public.tarefas_sessoes (token_hash, conta)
    values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_conta);
  return jsonb_build_object('token', v_token, 'usuario', v_usuario);
end;
$$;

create function public.tarefas_sair(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.tarefas_sessoes
    where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  return jsonb_build_object('ok', true);
end;
$$;

-- Recebe o que mudou no aparelho e devolve o que mudou nos outros desde p_cursor.
-- Se os dois lados mudaram o mesmo registro, fica a mudança mais recente.
create function public.tarefas_sincronizar(p_token text, p_cursor bigint, p_mudancas jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hash text := encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  v_conta uuid;
  v_cursor bigint;
  v_registros jsonb;
begin
  select conta into v_conta from public.tarefas_sessoes where token_hash = v_hash;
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
  return jsonb_build_object('cursor', v_cursor, 'registros', v_registros);
end;
$$;

revoke execute on function public.tarefas_situacao(), public.tarefas_criar_acesso(text, text),
  public.tarefas_entrar(text, text), public.tarefas_sair(text),
  public.tarefas_sincronizar(text, bigint, jsonb) from public, authenticated;
grant execute on function public.tarefas_situacao(), public.tarefas_criar_acesso(text, text),
  public.tarefas_entrar(text, text), public.tarefas_sair(text),
  public.tarefas_sincronizar(text, bigint, jsonb) to anon;
