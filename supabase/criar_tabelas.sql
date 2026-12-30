-- Painel Alpha Odonto. Rode uma vez no SQL Editor do Supabase.
-- Pode ser rodado de novo sem perder dados.

create table if not exists public.painel_vendedores (
  cod text primary key, nome text not null);
create table if not exists public.painel_vendas (
  dia date not null, ven text not null, qtd integer not null, valor numeric(16,4) not null,
  primary key (dia, ven));
create table if not exists public.painel_orcamentos (
  mes text not null, ven text not null, emitidos integer not null,
  pendentes integer not null, valor_pendente numeric(16,4) not null,
  primary key (mes, ven));
create table if not exists public.painel_abertos (
  id bigint primary key, data date not null, cliente text not null, ven text not null,
  valor numeric(16,4) not null);
create table if not exists public.painel_carga (
  unica boolean primary key default true check (unica),
  origem_em timestamp, gravada_em timestamptz not null, primeiro_ano integer not null);
create table if not exists public.painel_metas (
  mes text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'), ven text not null,
  valor numeric(14,2) not null check (valor > 0), primary key (mes, ven));
-- Quem pode abrir o painel. Ter login no projeto não basta: é preciso estar aqui.
create table if not exists public.painel_acessos (
  usuario uuid primary key references auth.users (id) on delete cascade);
-- edita = false: login só de consulta (o do cliente). Não altera metas, feriados nem férias.
alter table public.painel_acessos add column if not exists edita boolean not null default true;
alter table public.painel_acessos alter column edita set default false;
-- dia: 'MM-DD' vale todo ano; 'AAAA-MM-DD' vale só naquele ano.
-- fecha = false: naquele dia a empresa trabalha, mesmo sendo feriado nacional.
create table if not exists public.painel_feriados (
  dia text primary key check (dia ~ '^(\d{4}-)?(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'),
  nome text not null check (length(nome) between 1 and 60),
  fecha boolean not null default true,
  municipal boolean not null default false);
create table if not exists public.painel_ferias (
  ven text not null, de date not null, ate date not null,
  primary key (ven, de), check (ate >= de and ate - de <= 366));

-- Só o próprio banco usa estas funções, dentro das regras abaixo.
create schema if not exists painel_interno;
create or replace function painel_interno.liberado() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.painel_acessos where usuario = (select auth.uid())) $$;
grant usage on schema painel_interno to authenticated;
revoke all on function painel_interno.liberado() from public;
grant execute on function painel_interno.liberado() to authenticated;
create or replace function painel_interno.edita() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.painel_acessos where usuario = (select auth.uid()) and edita) $$;
revoke all on function painel_interno.edita() from public;
grant execute on function painel_interno.edita() to authenticated;
-- A página pergunta aqui se mostra as abas de cadastro.
create or replace function public.painel_edita() returns boolean
language sql stable set search_path = '' as $$ select painel_interno.edita() $$;
revoke all on function public.painel_edita() from public, anon;
grant execute on function public.painel_edita() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['vendedores','vendas','orcamentos','abertos','carga','metas','acessos'] loop
    execute format('alter table public.painel_%s enable row level security', t);
    execute format('revoke all on public.painel_%s from anon, authenticated', t);
    if t <> 'acessos' then
      execute format('drop policy if exists ler on public.painel_%s', t);
      execute format('create policy ler on public.painel_%s for select to authenticated
                      using ((select painel_interno.liberado()))', t);
      execute format('grant select on public.painel_%s to authenticated', t);
    end if;
  end loop;
end $$;

-- Feriados e férias: quem tem acesso lê; só quem edita altera.
do $$
declare t text;
begin
  foreach t in array array['feriados','ferias'] loop
    execute format('alter table public.painel_%s enable row level security', t);
    execute format('revoke all on public.painel_%s from anon, authenticated', t);
    execute format('drop policy if exists liberados on public.painel_%s', t);
    execute format('drop policy if exists ler on public.painel_%s', t);
    execute format('drop policy if exists editar on public.painel_%s', t);
    execute format('create policy ler on public.painel_%s for select to authenticated
                    using ((select painel_interno.liberado()))', t);
    execute format('create policy editar on public.painel_%s for all to authenticated
                    using ((select painel_interno.edita()))
                    with check ((select painel_interno.edita()))', t);
    execute format('grant select, insert, update, delete on public.painel_%s to authenticated', t);
  end loop;
end $$;

-- Metas de um ano, trocadas de uma vez. Só para quem edita.
-- metas: [{"mes":"2026-12","ven":"001","valor":166000}, ...]
create or replace function public.painel_salvar_metas(ano integer, metas jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not painel_interno.edita() then
    raise exception 'sem acesso' using errcode = '42501';
  end if;
  if exists (select 1 from jsonb_to_recordset(metas) as m(mes text)
             where m.mes is null or m.mes not like ano || '-%') then
    raise exception 'mês fora do ano' using errcode = '22023';
  end if;
  delete from public.painel_metas p where p.mes like ano || '-%';
  insert into public.painel_metas (mes, ven, valor)
    select m.mes, m.ven, m.valor from jsonb_to_recordset(metas) as m(mes text, ven text, valor numeric);
end $$;
revoke all on function public.painel_salvar_metas(integer, jsonb) from public, anon;
grant execute on function public.painel_salvar_metas(integer, jsonb) to authenticated;

-- Comissionamento: só o login completo lê e altera.
-- origem: de onde vem o resultado. 'manual' = digitado na tela.
create table if not exists public.painel_comissao_metas (
  id bigint generated always as identity primary key,
  nome text not null unique check (length(nome) between 1 and 60),
  origem text not null);
alter table public.painel_comissao_metas drop constraint if exists painel_comissao_metas_origem_check;
alter table public.painel_comissao_metas add constraint painel_comissao_metas_origem_check
  check (origem in ('faturamento','semanas','pedidos','ticket','conversao','cadastros','novos','pendentes','margem','manual'));
-- menor: menos é melhor; bate quem fica no alvo ou abaixo, e o alvo pode ser zero. Em 'pendentes' é sempre assim.
alter table public.painel_comissao_metas add column if not exists menor boolean not null default false;
-- alvo nulo: em faturamento vale a meta da aba Metas; em semanas não se usa. resultado: só nas manuais.
-- peso: quanto a meta batida paga, em % do faturamento do vendedor. Em semanas, vale por semana batida.
create table if not exists public.painel_comissoes (
  mes text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'), ven text not null,
  meta bigint not null references public.painel_comissao_metas (id),
  alvo numeric(14,2) check (alvo >= 0), peso numeric(6,3) not null check (peso between 0 and 100),
  resultado numeric(14,2) check (resultado >= 0),
  primary key (mes, ven, meta));
alter table public.painel_comissoes drop constraint if exists painel_comissoes_alvo_check;
alter table public.painel_comissoes add constraint painel_comissoes_alvo_check check (alvo >= 0);
-- semanas: as que valem na meta semanal, como {1,3}. Nulo: todas.
alter table public.painel_comissoes add column if not exists semanas smallint[];
-- basica: % pago sempre. limite: % adicional máximo, liberado só para quem bate a meta de faturamento.
-- concorre = false: o vendedor fica fora do adicional.
create table if not exists public.painel_comissao_regras (
  mes text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'), ven text not null,
  basica numeric(6,3) not null default 0 check (basica between 0 and 100),
  limite numeric(6,3) not null default 1 check (limite between 0 and 100),
  concorre boolean not null default true,
  primary key (mes, ven));
-- Percentuais com três casas, como 0,125.
alter table public.painel_comissoes alter column peso type numeric(6,3);
alter table public.painel_comissao_regras alter column basica type numeric(6,3), alter column limite type numeric(6,3);
do $$
declare t text;
begin
  foreach t in array array['comissao_metas','comissoes','comissao_regras'] loop
    execute format('alter table public.painel_%s enable row level security', t);
    execute format('revoke all on public.painel_%s from anon, authenticated', t);
    execute format('drop policy if exists editar on public.painel_%s', t);
    execute format('create policy editar on public.painel_%s for all to authenticated
                    using ((select painel_interno.edita()))
                    with check ((select painel_interno.edita()))', t);
    execute format('grant select, insert, update, delete on public.painel_%s to authenticated', t);
  end loop;
end $$;

-- Carga completa, em uma transação: o painel vê a anterior inteira ou a nova inteira.
create or replace function public.painel_gravar_carga(carga jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_array_length(carga->'vendas') = 0 then
    raise exception 'carga sem vendas' using errcode = '22023';
  end if;
  delete from public.painel_vendedores where true;
  insert into public.painel_vendedores
    select * from jsonb_to_recordset(carga->'vendedores') as x(cod text, nome text);
  delete from public.painel_vendas where true;
  insert into public.painel_vendas
    select * from jsonb_to_recordset(carga->'vendas') as x(dia date, ven text, qtd integer, valor numeric);
  delete from public.painel_orcamentos where true;
  insert into public.painel_orcamentos
    select * from jsonb_to_recordset(carga->'orcamentos')
      as x(mes text, ven text, emitidos integer, pendentes integer, valor_pendente numeric);
  delete from public.painel_abertos where true;
  insert into public.painel_abertos
    select * from jsonb_to_recordset(carga->'abertos')
      as x(id bigint, data date, cliente text, ven text, valor numeric);
  insert into public.painel_carga (unica, origem_em, gravada_em, primeiro_ano)
    values (true, (carga->>'origem_em')::timestamp, now(),
            (select extract(year from min(dia))::integer from public.painel_vendas))
    on conflict (unica) do update set origem_em = excluded.origem_em,
      gravada_em = excluded.gravada_em, primeiro_ano = excluded.primeiro_ano;
end $$;
revoke all on function public.painel_gravar_carga(jsonb) from public, anon, authenticated;
grant execute on function public.painel_gravar_carga(jsonb) to service_role;
-- Clientes novos por mês de cadastro e vendedor (vazio: sem vendedor). Só o login completo lê.
create table if not exists public.painel_novos (
  mes text not null, ven text not null, cadastrados integer not null, compraram integer not null,
  primary key (mes, ven));
alter table public.painel_novos enable row level security;
revoke all on public.painel_novos from anon, authenticated;
drop policy if exists ler on public.painel_novos;
create policy ler on public.painel_novos for select to authenticated using ((select painel_interno.edita()));
grant select on public.painel_novos to authenticated;
create or replace function public.painel_gravar_novos(novos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.painel_novos where true;
  insert into public.painel_novos
    select * from jsonb_to_recordset(novos) as x(mes text, ven text, cadastrados integer, compraram integer);
end $$;
revoke all on function public.painel_gravar_novos(jsonb) from public, anon, authenticated;
grant execute on function public.painel_gravar_novos(jsonb) to service_role;
-- Lucratividade por mês e vendedor: faturado e custo dos itens com custo; sem_custo é o faturado que ficou de fora. Só o login completo lê.
create table if not exists public.painel_lucro (
  mes text not null, ven text not null, faturado numeric(16,4) not null, custo numeric(16,4) not null,
  sem_custo numeric(16,4) not null, primary key (mes, ven));
alter table public.painel_lucro enable row level security;
revoke all on public.painel_lucro from anon, authenticated;
drop policy if exists ler on public.painel_lucro;
create policy ler on public.painel_lucro for select to authenticated using ((select painel_interno.edita()));
grant select on public.painel_lucro to authenticated;
create or replace function public.painel_gravar_lucro(lucro jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.painel_lucro where true;
  insert into public.painel_lucro
    select * from jsonb_to_recordset(lucro) as x(mes text, ven text, faturado numeric, custo numeric, sem_custo numeric);
end $$;
revoke all on function public.painel_gravar_lucro(jsonb) from public, anon, authenticated;
grant execute on function public.painel_gravar_lucro(jsonb) to service_role;
notify pgrst, 'reload schema';
