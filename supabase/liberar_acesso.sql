-- Rode depois de criar o usuário em Authentication > Users.
-- Troque pelo e-mail da pessoa. Repita para cada uma.
insert into public.painel_acessos (usuario)
select id from auth.users where email = lower('email-da-pessoa@exemplo.com')
on conflict do nothing;

-- Confira quem tem acesso:
select u.email from public.painel_acessos a join auth.users u on u.id = a.usuario;

-- Para tirar o acesso:
-- delete from public.painel_acessos where usuario = (select id from auth.users where email = 'email-da-pessoa@exemplo.com');
