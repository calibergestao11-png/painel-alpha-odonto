-- Atualiza a aba Comissionamento. Cole tudo no SQL Editor do Supabase e clique em Run. Pode rodar de novo.
alter table public.painel_comissao_metas drop constraint if exists painel_comissao_metas_origem_check;
alter table public.painel_comissao_metas add constraint painel_comissao_metas_origem_check
  check (origem in ('faturamento','semanas','pedidos','ticket','conversao','cadastros','novos','pendentes','manual'));
alter table public.painel_comissoes add column if not exists semanas smallint[];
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
alter table public.painel_comissao_metas add column if not exists menor boolean not null default false;
alter table public.painel_comissoes drop constraint if exists painel_comissoes_alvo_check;
alter table public.painel_comissoes add constraint painel_comissoes_alvo_check check (alvo >= 0);
alter table public.painel_comissoes alter column peso type numeric(6,3);
alter table public.painel_comissao_regras alter column basica type numeric(6,3), alter column limite type numeric(6,3);
update public.painel_comissao_metas set origem = 'pendentes'
  where origem = 'manual' and nome ~* 'or[cç]amentos? +pendentes?';
notify pgrst, 'reload schema';
