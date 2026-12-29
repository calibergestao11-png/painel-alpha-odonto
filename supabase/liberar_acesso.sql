-- Rode depois de criar o usuário em Authentication > Users.
-- Troque pelo e-mail da pessoa. Repita para cada uma.
-- true: acesso completo. false: só consulta, sem as abas Metas e Feriados e férias.
insert into public.painel_acessos (usuario, edita)
select id, false from auth.users where email = lower('email-da-pessoa@exemplo.com')
on conflict (usuario) do update set edita = excluded.edita;

-- Confira quem tem acesso:
select u.email, case when a.edita then 'completo' else 'só consulta' end as acesso
from public.painel_acessos a join auth.users u on u.id = a.usuario;

-- Para tirar o acesso:
-- delete from public.painel_acessos where usuario = (select id from auth.users where email = 'email-da-pessoa@exemplo.com');
