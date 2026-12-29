-- Feriados e férias do painel. Rode uma vez no SQL Editor do Supabase, depois de criar_tabelas.sql.
-- Pode ser rodado de novo sem perder dados.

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

-- Lê e altera só quem tem acesso ao painel.
do $$
declare t text;
begin
  foreach t in array array['feriados','ferias'] loop
    execute format('alter table public.painel_%s enable row level security', t);
    execute format('revoke all on public.painel_%s from anon, authenticated', t);
    execute format('drop policy if exists liberados on public.painel_%s', t);
    execute format('create policy liberados on public.painel_%s for all to authenticated
                    using ((select painel_interno.liberado()))
                    with check ((select painel_interno.liberado()))', t);
    execute format('grant select, insert, update, delete on public.painel_%s to authenticated', t);
  end loop;
end $$;
notify pgrst, 'reload schema';
