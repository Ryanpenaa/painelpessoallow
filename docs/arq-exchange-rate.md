# Cotação ARQ da TrackUp

O Supabase externo do projeto armazena uma cotação por data local (America/Manaus) em `public.trackup_fx_daily`. A tarefa `trackup-arq-daily-rate` tenta capturar a taxa em cada hora, aos 17 minutos, a partir das 06:00 locais. Depois de uma captura válida não sobrescreve o registro do dia.

Fonte independente: https://dolarhoy.net/brasil/ (taxa de venda ARQ, isto é, o custo em reais para adquirir um dólar digital). Não é API oficial do ARQ; a cotação real da transação pode variar. A função privada valida o trecho ARQ da página e mantém os registros anteriores caso a fonte falhe. A tabela de cotações públicas possui RLS e permite somente leitura por clientes.

O painel consulta essa tabela a cada cinco minutos quando aberto, usa cache quando indisponível, e exibe a data de captura. Contas em USD são convertidas; outras moedas não entram na conversão. O filtro de uma data usa a taxa registrada naquela data ou a última anterior. Datas anteriores ao primeiro registro mantêm a antiga referência manual de R$ 6,20; não são apresentadas como cotações históricas ARQ. Para períodos agregados, a média das taxas dos dias é explicitamente estimada: o retorno atual da Meta não traz o gasto por dia necessário para ponderação. Limites e gastos de hoje usam a taxa de hoje mesmo quando o filtro de período é diferente. ROAS, CTR e demais razões não recebem multiplicação de câmbio.

A cotação independe da sessão Meta e não envia informações de contas de anúncios à fonte externa.
