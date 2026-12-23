CREATE TABLE "usage_days" (
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"day" date DEFAULT (now() at time zone 'utc')::date NOT NULL,
	"area" text NOT NULL,
	"visits" integer DEFAULT 1 NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_days_organization_id_day_area_user_id_pk" PRIMARY KEY("organization_id","day","area","user_id"),
	CONSTRAINT "usage_days_area_valid" CHECK ("usage_days"."area" ~ '^[a-z][a-z-]{0,39}(/[a-z][a-z-]{0,39})?$')
);
--> statement-breakpoint
ALTER TABLE "usage_days" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_days" ADD CONSTRAINT "usage_days_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_days" ADD CONSTRAINT "usage_days_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "usage_days_tenant_isolation" ON "usage_days" AS PERMISSIVE FOR ALL TO public USING ("usage_days"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK ("usage_days"."organization_id" = nullif(current_setting('app.org_id', true), '')::uuid);--> statement-breakpoint
-- The admin Companies list: each company with what a platform admin needs to see how it uses
-- Bookalyze, as counts and dates only, never any of its books. Activity is counted since
-- p_since: days with any change or screen visit, changes (and how many came through the API or
-- an AI agent), screen visits and the areas visited, most first. p_org picks one company (the
-- detail page); p_search matches the company's name or slug, or a member's name or email.
-- Companies owned by a platform admin (p_exclude, lower-case emails) are left out.
CREATE OR REPLACE FUNCTION platform_companies(
  p_since timestamptz, p_exclude text[], p_search text, p_org uuid, p_limit integer, p_offset integer
)
RETURNS TABLE (
  organization_id uuid, name text, slug text, created_at timestamptz, country_code text,
  owner_name text, owner_email text, members bigint, plan_status text, plan_items text,
  modules text, last_active_at timestamptz, active_days bigint, changes bigint, api_changes bigint,
  visits bigint, areas text, transactions bigint, invoices bigint, other_documents bigint,
  bank_connections bigint, marketplaces bigint, products bigint, files bigint, total bigint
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
        (SELECT max(al.created_at) FROM audit_logs al WHERE al.organization_id = c.id),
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
      UNION
      SELECT ud.day FROM usage_days ud
        WHERE ud.organization_id = p.id AND ud.day >= (p_since AT TIME ZONE 'utc')::date
    ) d),
    (SELECT count(*) FROM audit_logs al WHERE al.organization_id = p.id AND al.created_at >= p_since),
    (SELECT count(*) FROM audit_logs al
      WHERE al.organization_id = p.id AND al.created_at >= p_since AND al.api_key_id IS NOT NULL),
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
-- One company's use since p_since, for the admin company page, as rows of
-- (kind, label, detail, n, last_at), never any of its books:
-- 'area': each screen area, its visits and last visit;
-- 'change': each kind of change (the audit action's first part, e.g. 'invoicing'), how many and
--   the last one; 'api' the same for changes made through the API or an AI agent;
-- 'day': each UTC day with activity: screen visits plus changes (label is the date);
-- 'person': each member (detail: email · role), their visits plus changes and when last active.
CREATE OR REPLACE FUNCTION platform_company_usage(p_org uuid, p_since timestamptz)
RETURNS TABLE (kind text, label text, detail text, n bigint, last_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'area', ud.area, NULL, sum(ud.visits)::bigint, max(ud.last_at)
  FROM usage_days ud
  WHERE ud.organization_id = p_org AND ud.day >= (p_since AT TIME ZONE 'utc')::date
  GROUP BY ud.area
  UNION ALL
  SELECT CASE WHEN al.api_key_id IS NULL THEN 'change' ELSE 'api' END,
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
