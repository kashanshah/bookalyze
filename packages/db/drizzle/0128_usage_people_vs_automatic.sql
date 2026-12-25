-- Changes Bookalyze makes on its own (the daily jobs: marketplace and bank syncs, stock
-- movements...) are saved with no person and no API key. They no longer count as a company
-- being active: active days, last active, changes and the daily activity count only screen
-- visits and changes a person made, in the app or through their API key or AI agent. The
-- automatic ones are counted apart (auto_changes, and the 'auto' rows of the company page).
DROP FUNCTION IF EXISTS platform_companies(timestamptz, text[], text, uuid, integer, integer);
--> statement-breakpoint
CREATE FUNCTION platform_companies(
  p_since timestamptz, p_exclude text[], p_search text, p_org uuid, p_limit integer, p_offset integer
)
RETURNS TABLE (
  organization_id uuid, name text, slug text, created_at timestamptz, country_code text,
  owner_name text, owner_email text, members bigint, plan_status text, plan_items text,
  modules text, last_active_at timestamptz, active_days bigint, changes bigint, api_changes bigint,
  auto_changes bigint, visits bigint, areas text, transactions bigint, invoices bigint,
  other_documents bigint, bank_connections bigint, marketplaces bigint, products bigint,
  files bigint, total bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH owners AS (
    SELECT DISTINCT ON (m.organization_id) m.organization_id, u.name, u.email
    FROM member m JOIN "user" u ON u.id = m.user_id
    ORDER BY m.organization_id, (m.role = 'owner') DESC, m.created_at
  ), companies AS (
    SELECT o.id, o.name, o.slug, o.created_at, ow.name AS owner_name, ow.email AS owner_email
    FROM organization o LEFT JOIN owners ow ON ow.organization_id = o.id
    WHERE (p_org IS NULL OR o.id = p_org)
      AND lower(coalesce(ow.email, '')) <> ALL (p_exclude)
      AND (coalesce(p_search, '') = ''
        OR o.name ILIKE '%' || p_search || '%' OR o.slug ILIKE '%' || p_search || '%'
        OR EXISTS (SELECT 1 FROM member m JOIN "user" u ON u.id = m.user_id
          WHERE m.organization_id = o.id
            AND (u.email ILIKE '%' || p_search || '%' OR u.name ILIKE '%' || p_search || '%')))
  ), activity AS (
    SELECT c.id,
      greatest(
        (SELECT max(al.created_at) FROM audit_logs al WHERE al.organization_id = c.id
          AND (al.actor_user_id IS NOT NULL OR al.api_key_id IS NOT NULL)),
        (SELECT max(ud.last_at) FROM usage_days ud WHERE ud.organization_id = c.id)
      ) AS last_active_at
    FROM companies c
  ), page AS (
    SELECT c.*, a.last_active_at, count(*) OVER () AS total
    FROM companies c JOIN activity a ON a.id = c.id
    ORDER BY a.last_active_at DESC NULLS LAST, c.created_at DESC, c.id
    LIMIT least(greatest(p_limit, 1), 200) OFFSET greatest(p_offset, 0)
  )
  SELECT
    p.id, p.name, p.slug, p.created_at, op.country_code::text, p.owner_name, p.owner_email,
    (SELECT count(*) FROM member m WHERE m.organization_id = p.id),
    sub.status,
    (SELECT string_agg(si.item_key, ', ' ORDER BY si.item_key) FROM subscription_items si
      WHERE si.organization_id = p.id),
    (SELECT string_agg(om.module_key, ', ' ORDER BY om.module_key) FROM organization_modules om
      WHERE om.organization_id = p.id AND om.enabled),
    p.last_active_at,
    (SELECT count(*) FROM (
      SELECT (al.created_at AT TIME ZONE 'utc')::date FROM audit_logs al
        WHERE al.organization_id = p.id AND al.created_at >= p_since
          AND (al.actor_user_id IS NOT NULL OR al.api_key_id IS NOT NULL)
      UNION
      SELECT ud.day FROM usage_days ud
        WHERE ud.organization_id = p.id AND ud.day >= (p_since AT TIME ZONE 'utc')::date
    ) d),
    (SELECT count(*) FROM audit_logs al WHERE al.organization_id = p.id AND al.created_at >= p_since
      AND (al.actor_user_id IS NOT NULL OR al.api_key_id IS NOT NULL)),
    (SELECT count(*) FROM audit_logs al
      WHERE al.organization_id = p.id AND al.created_at >= p_since AND al.api_key_id IS NOT NULL),
    (SELECT count(*) FROM audit_logs al
      WHERE al.organization_id = p.id AND al.created_at >= p_since
        AND al.actor_user_id IS NULL AND al.api_key_id IS NULL),
    (SELECT coalesce(sum(ud.visits), 0)::bigint FROM usage_days ud
      WHERE ud.organization_id = p.id AND ud.day >= (p_since AT TIME ZONE 'utc')::date),
    (SELECT string_agg(x.area, ', ' ORDER BY x.n DESC, x.area) FROM (
      SELECT split_part(ud.area, '/', 1) AS area, sum(ud.visits) AS n FROM usage_days ud
      WHERE ud.organization_id = p.id AND ud.day >= (p_since AT TIME ZONE 'utc')::date
      GROUP BY 1
    ) x),
    (SELECT count(*) FROM journal_entries je
      WHERE je.organization_id = p.id AND je.source <> 'reversal'),
    (SELECT count(*) FROM documents d WHERE d.organization_id = p.id AND d.kind = 'invoice'),
    (SELECT count(*) FROM documents d WHERE d.organization_id = p.id AND d.kind <> 'invoice'),
    (SELECT count(*) FROM connections cn WHERE cn.organization_id = p.id
      AND cn.provider IN ('wise', 'csv') AND cn.status <> 'disconnected'),
    (SELECT count(*) FROM connections cn WHERE cn.organization_id = p.id
      AND cn.provider NOT IN ('wise', 'csv') AND cn.status <> 'disconnected'),
    (SELECT count(*) FROM products pr WHERE pr.organization_id = p.id),
    (SELECT count(*) FROM attachments af WHERE af.organization_id = p.id),
    p.total
  FROM page p
  LEFT JOIN organization_profiles op ON op.organization_id = p.id
  LEFT JOIN subscriptions sub ON sub.organization_id = p.id
  ORDER BY p.last_active_at DESC NULLS LAST, p.created_at DESC, p.id
$$;
--> statement-breakpoint
-- One company's use since p_since, as rows of (kind, label, detail, n, last_at):
-- 'area': each screen area, its visits and last visit;
-- 'change': each kind of change a person made in the app, how many and the last one;
-- 'api' the same for changes made through the API or an AI agent;
-- 'auto' the same for changes Bookalyze made on its own (no person, no API key);
-- 'day': each UTC day with activity: screen visits plus changes by people (not 'auto');
-- 'person': each member (detail: email · role), their visits plus changes and when last active.
CREATE OR REPLACE FUNCTION platform_company_usage(p_org uuid, p_since timestamptz)
RETURNS TABLE (kind text, label text, detail text, n bigint, last_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'area', ud.area, NULL, sum(ud.visits)::bigint, max(ud.last_at)
  FROM usage_days ud
  WHERE ud.organization_id = p_org AND ud.day >= (p_since AT TIME ZONE 'utc')::date
  GROUP BY ud.area
  UNION ALL
  SELECT CASE
      WHEN al.api_key_id IS NOT NULL THEN 'api'
      WHEN al.actor_user_id IS NOT NULL THEN 'change'
      ELSE 'auto'
    END,
    split_part(al.action, '.', 1), NULL, count(*), max(al.created_at)
  FROM audit_logs al
  WHERE al.organization_id = p_org AND al.created_at >= p_since
  GROUP BY 1, 2
  UNION ALL
  SELECT 'day', d.day::text, NULL, sum(d.n)::bigint, NULL
  FROM (
    SELECT ud.day, sum(ud.visits) AS n FROM usage_days ud
    WHERE ud.organization_id = p_org AND ud.day >= (p_since AT TIME ZONE 'utc')::date
    GROUP BY ud.day
    UNION ALL
    SELECT (al.created_at AT TIME ZONE 'utc')::date, count(*) FROM audit_logs al
    WHERE al.organization_id = p_org AND al.created_at >= p_since
      AND (al.actor_user_id IS NOT NULL OR al.api_key_id IS NOT NULL)
    GROUP BY 1
  ) d
  GROUP BY d.day
  UNION ALL
  SELECT 'person', u.name, u.email || ' · ' || m.role,
    (SELECT coalesce(sum(ud.visits), 0) FROM usage_days ud
      WHERE ud.organization_id = p_org AND ud.user_id = u.id
        AND ud.day >= (p_since AT TIME ZONE 'utc')::date)::bigint
    + (SELECT count(*) FROM audit_logs al
      WHERE al.organization_id = p_org AND al.actor_user_id = u.id AND al.created_at >= p_since),
    greatest(
      (SELECT max(ud.last_at) FROM usage_days ud WHERE ud.organization_id = p_org AND ud.user_id = u.id),
      (SELECT max(al.created_at) FROM audit_logs al
        WHERE al.organization_id = p_org AND al.actor_user_id = u.id)
    )
  FROM member m JOIN "user" u ON u.id = m.user_id
  WHERE m.organization_id = p_org
$$;
