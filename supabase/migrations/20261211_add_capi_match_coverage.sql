-- Non-personal coverage flags for each CAPI Purchase delivery.
-- Existing rows remain NULL to clearly mark historical deliveries as unmeasured.
ALTER TABLE public.trackup_meta_deliveries
  ADD COLUMN IF NOT EXISTS match_coverage jsonb;

COMMENT ON COLUMN public.trackup_meta_deliveries.match_coverage IS
  'Boolean availability flags for Meta CAPI matching fields; contains no raw customer data.';