# TrackUp — fila CAPI e conciliação (21/12/2026)

## Implantação
- Novo projeto de tracking: `ystxfmrhbqybdilmuzwc`, Edge Function `trackup-checkouts`.
- Projeto financeiro independente: `xahydzcmpikbioeyvwst`, Edge Function `trackup-reconciliation` (código em `supabase/legacy-functions/trackup-reconciliation/index.ts`).
- O worker usa o cron já disponível no projeto financeiro: `trackup-capi-health-every-2-minutes`.
- Segredo dedicado no Vault: `trackup_delivery_reconcile_worker_v1`. Nunca inserir valor do segredo neste repositório. O endpoint compara SHA-256 em tempo constante.
- Sem alterar schema gerenciado pelo Lovable. A fila usa `trackup_meta_deliveries`: status, attempts, last_attempt_at e envelope versionado criptografado em last_response. Após aceite, salva apenas metadados e limpa o payload. O endpoint nunca retorna ciphertext.
- Reenvia apenas Purchase autêntico originado de webhook de venda aprovada, mantendo event ID, pixel e timestamp; usa aprovação real quando disponível e tempo de recepção como fallback. CAS (status + attempts), lease 2 min, até 6 tentativas, backoff, limite de 24h desde enfileiramento e 7 dias desde timestamp. Falhas permanentes ou legados sem envelope exigem revisão. Não reenviar sent.
- Appmax fornece contagens agregadas de produtos Vega 3MKJ1N e 3N1GNC. Compara data comercial America/Sao_Paulo. Potenciais diferenças não comprovam correspondência individual; não são fonte de criação de Purchase. Outras plataformas só têm saúde da entrega, não fonte financeira independente.
- Worker consulta divergência do dia a cada 2 min, com tolerância inicial de 5 minutos, e grava avisos no log. Interface atualiza a cada 60s e apresenta alertas; não é notificação push.
- Não modifica pixels, credenciais de checkout, campanhas ou orçamento.

## Cron (executar somente no projeto financeiro)
A chave deve existir no Vault e seu hash ser compatível com o backend. O comando não contém a chave em claro.

```sql
select cron.schedule('trackup-capi-health-every-2-minutes','*/2 * * * *',$trackup$
with financial as (
select (approved_at at time zone 'America/Sao_Paulo')::date as date,
case source_product_name when 'Mecânica Automotiva do Zero' then '3MKJ1N' when 'Aprenda Mecanica Automotiva!' then '3N1GNC' end as external_product_id,
count(*)::int as approved
from public.tracking_financial_sales
where source_platform='appmax' and status='approved'
and source_product_name in ('Mecânica Automotiva do Zero','Aprenda Mecanica Automotiva!')
and approved_at >= ((now() at time zone 'America/Sao_Paulo')::date::timestamp at time zone 'America/Sao_Paulo')
and approved_at <= now()-interval '5 minutes'
group by 1,2)
select net.http_post(
url:='https://ystxfmrhbqybdilmuzwc.supabase.co/functions/v1/trackup-checkouts?worker=1',
headers:=jsonb_build_object('Content-Type','application/json','x-trackup-worker',(select decrypted_secret from vault.decrypted_secrets where name='trackup_delivery_reconcile_worker_v1')),
body:=jsonb_build_object('approved_counts',coalesce((select jsonb_agg(to_jsonb(financial)) from financial),'[]'::jsonb)),
timeout_milliseconds:=30000) as request_id
$trackup$);
```

## Testes
`node --test supabase/functions/trackup-checkouts/index.test.mjs` (Node 24).
Para uma venda real, confirmar o status sent e events_received > 0. Não testar usando Purchase fictício em pixel de produção.
