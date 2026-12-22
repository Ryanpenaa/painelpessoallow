-- Add Zuptos as a distinct per-product checkout provider. Does not create connections.
ALTER TABLE public.trackup_webhook_connections
  DROP CONSTRAINT trackup_webhook_connections_platform_check,
  ADD CONSTRAINT trackup_webhook_connections_platform_check CHECK (platform IN ('cakto','hotmart','vega','wiven','zuptos','other'));
