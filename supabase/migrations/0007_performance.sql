-- 0007 · Performances : index sur les clés étrangères et évaluation unique de auth.uid() dans les politiques RLS.
-- Aucune règle d'accès n'est modifiée : seules la forme des expressions et les index changent.

-- 1) Index manquants sur les clés étrangères (jointures et suppressions en cascade plus rapides).
do $$
declare r record; cols text; idxname text;
begin
  for r in
    select c.oid as conid, c.conrelid, c.conname, c.conkey, t.relname as tbl
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where c.contype = 'f' and n.nspname = 'public'
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid and i.indisvalid
          and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey
      )
  loop
    select string_agg(quote_ident(a.attname), ', ' order by k.ord) into cols
    from unnest(r.conkey) with ordinality as k(attnum, ord)
    join pg_attribute a on a.attrelid = r.conrelid and a.attnum = k.attnum;
    idxname := 'fk_' || left(r.tbl, 24) || '_' || substr(md5(r.conname), 1, 10);
    execute format('create index if not exists %I on public.%I (%s)', idxname, r.tbl, cols);
  end loop;
end $$;

-- 2) auth.uid() devient (select auth.uid()) : évalué une seule fois par requête et non par ligne.
do $$
declare p record; q text; w text; stmt text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') ~ 'auth\.uid\(\)' or coalesce(with_check, '') ~ 'auth\.uid\(\)')
  loop
    q := case when p.qual is null then null else regexp_replace(p.qual, '\(\s*select\s+auth\.uid\(\)[^)]*\)|auth\.uid\(\)', '(select auth.uid())', 'gi') end;
    w := case when p.with_check is null then null else regexp_replace(p.with_check, '\(\s*select\s+auth\.uid\(\)[^)]*\)|auth\.uid\(\)', '(select auth.uid())', 'gi') end;
    stmt := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    if q is not null then stmt := stmt || ' using (' || q || ')'; end if;
    if w is not null then stmt := stmt || ' with check (' || w || ')'; end if;
    execute stmt;
  end loop;
end $$;
