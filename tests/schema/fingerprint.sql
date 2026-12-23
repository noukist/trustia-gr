-- =============================================================
-- tests/schema/fingerprint.sql: the shape of a database, one line per part
-- =============================================================
-- Reads only the catalogue: no row of any person, no key, no secret.
-- The same query runs on the live database and on the throwaway copy,
-- and tests/schema/check.mjs shows where the two differ.
-- Long texts (functions) are kept as a hash. Spaces and comments do not count.
-- =============================================================
WITH ns AS (SELECT oid, nspname FROM pg_namespace WHERE nspname IN ('public', 'private')),
rel AS (SELECT c.*, ns.nspname FROM pg_class c JOIN ns ON ns.oid = c.relnamespace),
own AS (SELECT p.*, ns.nspname FROM pg_proc p JOIN ns ON ns.oid = p.pronamespace
        WHERE NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.classid = 'pg_proc'::regclass AND d.deptype = 'e')),
parts AS (
  SELECT 'table' AS kind, nspname || '.' || relname AS name,
         'rls=' || relrowsecurity || ' forced=' || relforcerowsecurity AS def
  FROM rel WHERE relkind IN ('r', 'p')
  UNION ALL
  SELECT 'column', rel.nspname || '.' || rel.relname || '.' || a.attname,
         format_type(a.atttypid, a.atttypmod) || CASE WHEN a.attnotnull THEN ' not null' ELSE '' END
         || COALESCE(' default ' || pg_get_expr(d.adbin, d.adrelid), '') || CASE WHEN a.attgenerated <> '' THEN ' generated' ELSE '' END
  FROM rel JOIN pg_attribute a ON a.attrelid = rel.oid AND a.attnum > 0 AND NOT a.attisdropped
  LEFT JOIN pg_attrdef d ON d.adrelid = rel.oid AND d.adnum = a.attnum WHERE rel.relkind IN ('r', 'p')
  UNION ALL
  -- The name is left out of the key: only what the rule says matters
  SELECT 'constraint', rel.nspname || '.' || rel.relname || ': ' || pg_get_constraintdef(c.oid), 'valid=' || c.convalidated
  FROM pg_constraint c JOIN rel ON rel.oid = c.conrelid WHERE c.contype <> 'n'
  UNION ALL
  SELECT 'index', rel.nspname || '.' || rel.relname || ': ' || regexp_replace(pg_get_indexdef(i.indexrelid), 'INDEX \S+ ON', 'INDEX ON'), ''
  FROM pg_index i JOIN rel ON rel.oid = i.indrelid
  UNION ALL
  SELECT 'view', nspname || '.' || relname, md5(regexp_replace(pg_get_viewdef(oid), '\s+', ' ', 'g')) || ' ' || COALESCE(reloptions::text, '')
  FROM rel WHERE relkind IN ('v', 'm')
  UNION ALL
  SELECT 'type', ns.nspname || '.' || t.typname, (SELECT string_agg(enumlabel, ',' ORDER BY enumsortorder) FROM pg_enum WHERE enumtypid = t.oid)
  FROM pg_type t JOIN ns ON ns.oid = t.typnamespace WHERE t.typtype = 'e'
  UNION ALL
  SELECT 'function', nspname || '.' || proname || '(' || pg_get_function_identity_arguments(oid) || ')',
         pg_get_function_result(oid) || CASE WHEN prosecdef THEN ' definer' ELSE '' END || ' ' || provolatile::text || ' '
         || COALESCE(proconfig::text, '') || ' ' || md5(regexp_replace(regexp_replace(prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g'))
  FROM own
  UNION ALL
  SELECT 'may run', nspname || '.' || proname || '(' || pg_get_function_identity_arguments(own.oid) || ')',
         (SELECT string_agg(r, ',') FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r WHERE has_function_privilege(r, own.oid, 'EXECUTE'))
  FROM own
  UNION ALL
  SELECT 'trigger', n.nspname || '.' || c.relname || '.' || t.tgname, regexp_replace(pg_get_triggerdef(t.oid), '\s+', ' ', 'g') || ' ' || t.tgenabled::text
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_proc p ON p.oid = t.tgfoid
  WHERE NOT t.tgisinternal AND (n.nspname IN ('public', 'private') OR p.pronamespace IN (SELECT oid FROM ns))
  UNION ALL
  SELECT 'policy', schemaname || '.' || tablename || '.' || policyname,
         permissive || ' ' || cmd || ' to ' || array_to_string(roles, ',')
         || ' using ' || COALESCE(regexp_replace(qual, '\s+', ' ', 'g'), '-') || ' check ' || COALESCE(regexp_replace(with_check, '\s+', ' ', 'g'), '-')
  FROM pg_policies WHERE schemaname IN ('public', 'private', 'storage')
  UNION ALL
  SELECT 'may use', rel.nspname || '.' || rel.relname || ' ' || r,
         (SELECT string_agg(p, ',') FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p WHERE has_table_privilege(r, rel.oid, p))
  FROM rel, unnest(ARRAY['anon', 'authenticated', 'service_role']) r WHERE rel.relkind IN ('r', 'p', 'v', 'm')
  UNION ALL
  -- Rights given column by column (names and emails of professionals are closed this way)
  SELECT 'may use columns', rel.nspname || '.' || rel.relname || ' ' || r || ' ' || p, string_agg(a.attname, ',' ORDER BY a.attname)
  FROM rel JOIN pg_attribute a ON a.attrelid = rel.oid AND a.attnum > 0 AND NOT a.attisdropped,
       unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['SELECT', 'INSERT', 'UPDATE']) p
  WHERE rel.relkind IN ('r', 'p', 'v') AND NOT has_table_privilege(r, rel.oid, p) AND has_column_privilege(r, rel.oid, a.attnum, p)
  GROUP BY rel.nspname, rel.relname, r, p
  UNION ALL
  SELECT 'bucket', id, 'public=' || public || ' size=' || COALESCE(file_size_limit::text, '-') || ' types=' || COALESCE(array_to_string(allowed_mime_types, ','), '-')
  FROM storage.buckets
  UNION ALL
  SELECT 'extension', extname, n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
  WHERE extname NOT IN ('plpgsql', 'supabase_vault', 'pg_stat_statements') -- part of every Supabase
  UNION ALL
  SELECT 'event trigger', evtname, evtevent || ' ' || array_to_string(evttags, ',') || ' ' || p.proname || ' ' || evtenabled::text
  FROM pg_event_trigger e JOIN pg_proc p ON p.oid = e.evtfoid WHERE p.pronamespace IN (SELECT oid FROM ns)
  UNION ALL
  SELECT 'clock', jobname, schedule || ' ' || command || ' active=' || active FROM cron.job
)
SELECT string_agg(kind || E'\t' || name || E'\t' || COALESCE(def, ''), E'\n' ORDER BY kind COLLATE "C", name COLLATE "C", def COLLATE "C") AS shape FROM parts
