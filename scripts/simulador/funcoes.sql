CREATE OR REPLACE FUNCTION public.wa_chave(telefone text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT right(regexp_replace(coalesce(telefone, ''), '[^0-9]', '', 'g'), 8)
$$;