# Controladoria Comercial da Alpha Odonto

Página de acompanhamento de vendas e metas, publicada pelo GitHub Pages. Os dados e o login ficam no Supabase.

- `docs/`: a página
- `sincronizar/`: lê o banco do ERP na Hostinger (só consulta) e grava os totais no Supabase
- `.github/workflows/atualizar.yml`: roda a sincronização todo dia, às 7h17 e às 11h17 de Cuiabá
- `supabase/`: tabelas e regras de acesso

**Este repositório é público.** Senhas ficam só em *Settings > Secrets*. Não coloque aqui planilhas, dados de clientes nem a chave *secret* do Supabase.

## Instalação

### 1. Supabase
1. Em **SQL Editor**, cole o conteúdo de [`supabase/criar_tabelas.sql`](supabase/criar_tabelas.sql) e clique em **Run**.
2. Em **Authentication > Users > Add user**, crie o usuário com e-mail e senha e marque **Auto Confirm User**.
3. No **SQL Editor**, rode [`supabase/liberar_acesso.sql`](supabase/liberar_acesso.sql) com esse e-mail, trocando `false` por `true` para acesso completo. Com `false`, a pessoa só consulta: não vê as abas Metas e Feriados e férias nem altera nada. Só quem for liberado aqui vê os dados.
4. Em **Settings > API Keys**, copie a chave **publishable** e a chave **secret**.

### 2. Hostinger (só se a atualização falhar com o código 1045 ou 2003)
1. Em **Bancos de dados > MySQL remoto**, escolha o banco, marque **Qualquer host** e clique em **Criar**. É necessário porque o endereço do GitHub muda a cada execução.
2. Como o banco passa a aceitar conexão de qualquer endereço, use uma senha longa e exclusiva. Se trocar a senha, atualize também os programas que já usam esse usuário.

### 3. GitHub
1. Em **Settings > Secrets and variables > Actions > New repository secret**, crie:

| Nome | Valor |
|---|---|
| `MYSQL_HOST` | servidor do MySQL da Hostinger |
| `MYSQL_BANCO` | nome do banco |
| `MYSQL_USUARIO` | usuário do banco |
| `MYSQL_SENHA` | senha do banco |
| `SUPABASE_URL` | endereço do projeto, como `https://xxxx.supabase.co` |
| `SUPABASE_SECRET_KEY` | a chave **secret** |

2. Em `docs/config.js`, preencha `SUPABASE_URL` e `SUPABASE_CHAVE` com a chave **publishable**.
3. Em **Actions > Atualizar painel**, clique em **Run workflow** e espere ficar verde.
4. Em **Settings > Pages**, escolha **Deploy from a branch**, `main`, pasta `/docs`. O endereço aparece ali em cerca de um minuto.

## Regras

- Vendas: movimentos 2.2.01 e 2.2.04, sem notas com status C.
- Realizado: bruto − desconto − despesa da nota, menos as devoluções (2.3.01 e 2.3.05).
- Orçamentos: movimento 2.1.03. Em aberto: STATUSPEDIDO D, feitos no mês escolhido.
- Conversão: pedidos ÷ (pedidos + orçamentos em aberto do mês).
- Só aparecem vendedores com venda no período, e os totais somam só eles.
- Dias úteis: segunda a sexta, sem feriados nacionais, 24/12, 31/12 e os dias cadastrados na aba **Feriados e férias**. Ali também se marca o feriado em que a empresa trabalha.
- Férias: os dias não contam como úteis para o vendedor no ritmo, na meta diária e na projeção. A meta do mês não muda. Nos totais, ritmo e projeção somam os de cada vendedor.
- Datas dentro do mês (Visão mês e Visão diária): tudo passa a valer só para o período, e a meta é a do mês proporcional aos dias úteis escolhidos.
- Comissionamento (só login completo): a comissão básica é um % do faturamento do vendedor. Quem bate a meta de faturamento da aba Metas libera o adicional, que soma os pesos das metas batidas, até o limite (1% por padrão, editável por mês); os pesos devem somar o limite, a tela avisa quando não fecham, e a comissão para nele. Quem está desmarcado em “Concorre ao adicional” só recebe a básica. O faturamento segue a regra do Realizado. Dá para preparar meses futuros, até o fim do ano que vem.
- Semanas batidas: conta as semanas em que o vendedor alcançou a meta da própria semana (a do mês proporcional aos dias úteis dele nela). Dá para marcar quais semanas valem; cada uma delas que for batida paga o peso. Semana inteira de férias é paga se o vendedor bater a meta de faturamento do mês.
- Clientes novos (metas de comissão): cadastrados no mês, sem fornecedores (tipo F). “Novos clientes cadastrados” conta para o vendedor do primeiro movimento do cliente (venda, pedido ou orçamento) até o fim do mês; quem não tem nenhum fica sem vendedor. “Venda para novos clientes” conta quantos deles compraram no próprio mês, para quem fez a primeira venda. Cada cliente conta uma vez.
- Orçamentos pendentes (meta de comissão): os feitos no mês e ainda em aberto. Bate quem fica no alvo ou abaixo, e o alvo pode ser zero. Metas digitadas também podem ser do tipo “menos é melhor”.
- Margem de lucro (meta de comissão): (faturamento − custo) ÷ faturamento, por vendedor da nota. O custo é o do dia da venda, gravado no item (VALORFINANCEIRO). Itens sem custo ficam fora dos dois lados, e devoluções descontam faturamento e custo. É margem bruta: não desconta impostos, taxas nem comissão. Só o login completo lê, também no banco.
- Vendedor com cadastro repetido no Puma: ponha os códigos em `UNIR`, em `sincronizar.py`. Vendas, orçamentos, clientes novos e margem somam no código que fica, em todos os meses.
- Ano contra ano: cada mês contra o mesmo mês do ano anterior. O mês em andamento e o acumulado vão até o mesmo dia nos dois anos (o último com vendas carregadas).
- Média diária: realizado até ontem ÷ dias úteis passados. Projeção: média × dias úteis do mês.

Tipos de movimento e status ficam no começo de `sincronizar/sincronizar.py`. O vendedor com total separado fica em `docs/config.js`.

## Se parar de atualizar

O painel avisa quando os dados têm mais de 36 horas. Abra **Actions > Atualizar painel** para ver o motivo. O GitHub pode desligar o agendamento de repositórios públicos sem alterações há 60 dias; a rotina tenta evitar isso, mas, se acontecer, clique em **Enable workflow**.

`docs/supabase.js` é a biblioteca [supabase-js](https://github.com/supabase/supabase-js) 2.121.0, licença MIT.
