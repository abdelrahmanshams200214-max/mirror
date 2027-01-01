-- ============================================================
-- مرآة (Mirror): استعلامات التحقق بعد الترحيل (docs/checks.sql)
-- المرجع: docs/antigravity-handoff-v2.6.md (§4.6) · docs/decisions.md (ADR-01, ADR-14)
-- تُشغَّل في محرر SQL بجلسة المستخدم نفسه (auth.uid()) وتُقارَن بأرقام الملف المنقول.
-- ============================================================

-- (1) أعداد الصفوف: تُقارَن بعدد عناصر كل مصفوفة في ملف JSON المنقول (المستوى 1)
SELECT 'periods' AS t, count(*) FROM public.periods WHERE deleted_at IS NULL
UNION ALL SELECT 'goals', count(*) FROM public.goals WHERE deleted_at IS NULL
UNION ALL SELECT 'stage_items', count(*) FROM public.stage_items WHERE deleted_at IS NULL
UNION ALL SELECT 'actions', count(*) FROM public.actions WHERE deleted_at IS NULL
UNION ALL SELECT 'action_goal_links', count(*) FROM public.action_goal_links
UNION ALL SELECT 'action_targets', count(*) FROM public.action_targets
UNION ALL SELECT 'logs_all', count(*) FROM public.logs
UNION ALL SELECT 'logs_live', count(*) FROM public.logs WHERE NOT voided AND deleted_at IS NULL
UNION ALL SELECT 'week_targets', count(*) FROM public.week_targets
UNION ALL SELECT 'week_snapshots', count(*) FROM public.week_snapshots
UNION ALL SELECT 'goal_week_snapshots', count(*) FROM public.goal_week_snapshots
UNION ALL SELECT 'day_marks', count(*) FROM public.day_marks WHERE deleted_at IS NULL
UNION ALL SELECT 'action_exceptions', count(*) FROM public.action_exceptions WHERE deleted_at IS NULL
UNION ALL SELECT 'goal_links', count(*) FROM public.goal_links WHERE deleted_at IS NULL
UNION ALL SELECT 'negative_habits', count(*) FROM public.negative_habits WHERE deleted_at IS NULL
UNION ALL SELECT 'negative_occurrences', count(*) FROM public.negative_occurrences WHERE deleted_at IS NULL
UNION ALL SELECT 'templates', count(*) FROM public.templates WHERE deleted_at IS NULL
UNION ALL SELECT 'timer_sessions', count(*) FROM public.timer_sessions
UNION ALL SELECT 'goal_changes', count(*) FROM public.goal_changes
ORDER BY 1;

-- (2) مجموع الكميات لكل فعل (كل الصفوف، ثم غير الملغاة — المستوى 2)
SELECT a.id, a.name, a.measure_type, a.unit, a.unit_key,
       count(l.id) AS rows_all,
       count(l.id) FILTER (WHERE NOT l.voided AND l.deleted_at IS NULL) AS rows_live,
       coalesce(sum(l.quantity), 0) AS qty_all,
       coalesce(sum(l.quantity) FILTER (WHERE NOT l.voided AND l.deleted_at IS NULL AND l.kind = 'entry'), 0) AS qty_entries_live
  FROM public.actions a
  LEFT JOIN public.logs l ON l.action_id = a.id
 WHERE a.deleted_at IS NULL
 GROUP BY a.id, a.name, a.measure_type, a.unit, a.unit_key
 ORDER BY a.name;

-- (3) مجموع اليوم لكل فعل (قاعدة القراءة في §3.4: إضافات غير ملغاة، أو آخر تصحيح للنطاق نفسه)
WITH live AS (
  SELECT * FROM public.logs WHERE NOT voided AND deleted_at IS NULL
),
row_corr AS (
  SELECT DISTINCT ON (sid.id) sid.id AS target_id, c.quantity
    FROM live c, unnest(c.supersedes) AS sid (id)
   WHERE c.kind = 'correction' AND c.scope = 'row'
   ORDER BY sid.id, c.server_updated_at DESC, c.sync_seq DESC
),
entries AS (
  SELECT e.action_id, e.log_date,
         sum(coalesce(rc.quantity, e.quantity)) AS qty
    FROM live e
    LEFT JOIN row_corr rc ON rc.target_id = e.id
   WHERE e.kind = 'entry'
   GROUP BY e.action_id, e.log_date
),
day_corr AS (
  SELECT DISTINCT ON (action_id, log_date) action_id, log_date, quantity
    FROM live
   WHERE kind = 'correction' AND scope = 'day'
   ORDER BY action_id, log_date, server_updated_at DESC, sync_seq DESC
)
SELECT coalesce(d.action_id, en.action_id) AS action_id,
       coalesce(d.log_date, en.log_date)   AS log_date,
       coalesce(d.quantity, en.qty, 0)     AS day_total
  FROM day_corr d
  FULL JOIN entries en
    ON en.action_id = d.action_id AND en.log_date = d.log_date
 ORDER BY 2 DESC, 1;

-- (4) نسبة كل هدف عددي أو زمني: البسط داخل فترات الربط فقط بلا سقف (§7.2، §7.12)
WITH live AS (
  SELECT * FROM public.logs WHERE NOT voided AND deleted_at IS NULL
),
row_corr AS (
  SELECT DISTINCT ON (sid.id) sid.id AS target_id, c.quantity
    FROM live c, unnest(c.supersedes) AS sid (id)
   WHERE c.kind = 'correction' AND c.scope = 'row'
   ORDER BY sid.id, c.server_updated_at DESC, c.sync_seq DESC
),
entries AS (
  SELECT e.action_id, e.log_date, sum(coalesce(rc.quantity, e.quantity)) AS qty
    FROM live e
    LEFT JOIN row_corr rc ON rc.target_id = e.id
   WHERE e.kind = 'entry'
   GROUP BY e.action_id, e.log_date
),
day_corr AS (
  SELECT DISTINCT ON (action_id, log_date) action_id, log_date, quantity
    FROM live
   WHERE kind = 'correction' AND scope = 'day'
   ORDER BY action_id, log_date, server_updated_at DESC, sync_seq DESC
),
day_qty AS (
  SELECT coalesce(d.action_id, en.action_id) AS action_id,
         coalesce(d.log_date, en.log_date)   AS log_date,
         coalesce(d.quantity, en.qty, 0)     AS qty
    FROM day_corr d
    FULL JOIN entries en ON en.action_id = d.action_id AND en.log_date = d.log_date
)
SELECT g.id, g.name, g.measure_type, g.unit, g.total_target,
       coalesce(sum(dq.qty), 0) AS achieved,
       round(coalesce(sum(dq.qty), 0) / nullif(g.total_target, 0) * 100) AS pct
  FROM public.goals g
  LEFT JOIN public.action_goal_links l ON l.goal_id = g.id
  LEFT JOIN public.actions a ON a.id = l.action_id
  LEFT JOIN day_qty dq ON dq.action_id = a.id
       AND dq.log_date BETWEEN l.from_date AND coalesce(l.to_date, current_date)
 WHERE g.deleted_at IS NULL AND g.measure_type <> 'stages'
 GROUP BY g.id, g.name, g.measure_type, g.unit, g.total_target
 ORDER BY g.name;

-- (5) نسبة هدف المراحل وفق ADR-01 (§4.3، §10.9):
-- البسط = المكتملة؛ المقام = النشطة + المكتملة + الملغاة التي كانت قد اكتملت سابقًا (completed_on IS NOT NULL)
SELECT g.id, g.name, g.total_target,
       count(s.id) FILTER (WHERE s.status = 'done') AS done_stages,
       count(s.id) FILTER (WHERE s.status = 'active') AS active_stages,
       count(s.id) FILTER (WHERE s.status = 'cancelled' AND s.completed_on IS NOT NULL) AS cancelled_after_done_stages,
       count(s.id) FILTER (WHERE s.status = 'cancelled' AND s.completed_on IS NULL) AS cancelled_never_done_stages,
       round(
         count(s.id) FILTER (WHERE s.status = 'done')::numeric
         / nullif(
             count(s.id) FILTER (
               WHERE s.status IN ('done', 'active')
                  OR (s.status = 'cancelled' AND s.completed_on IS NOT NULL)
             ),
             0
           ) * 100
       ) AS pct
  FROM public.goals g
  LEFT JOIN public.stage_items s ON s.goal_id = g.id AND s.deleted_at IS NULL
 WHERE g.deleted_at IS NULL AND g.measure_type = 'stages'
 GROUP BY g.id, g.name, g.total_target
 ORDER BY g.name;

-- (6) نسبة الأب من الأبناء المتحدين في المقياس والوحدة، والمقام هدف الأب (§7.9، §10.24)
WITH live AS (
  SELECT * FROM public.logs WHERE NOT voided AND deleted_at IS NULL
),
row_corr AS (
  SELECT DISTINCT ON (sid.id) sid.id AS target_id, c.quantity
    FROM live c, unnest(c.supersedes) AS sid (id)
   WHERE c.kind = 'correction' AND c.scope = 'row'
   ORDER BY sid.id, c.server_updated_at DESC, c.sync_seq DESC
),
entries AS (
  SELECT e.action_id, e.log_date, sum(coalesce(rc.quantity, e.quantity)) AS qty
    FROM live e
    LEFT JOIN row_corr rc ON rc.target_id = e.id
   WHERE e.kind = 'entry'
   GROUP BY e.action_id, e.log_date
),
day_corr AS (
  SELECT DISTINCT ON (action_id, log_date) action_id, log_date, quantity
    FROM live
   WHERE kind = 'correction' AND scope = 'day'
   ORDER BY action_id, log_date, server_updated_at DESC, sync_seq DESC
),
day_qty AS (
  SELECT coalesce(d.action_id, en.action_id) AS action_id,
         coalesce(d.log_date, en.log_date)   AS log_date,
         coalesce(d.quantity, en.qty, 0)     AS qty
    FROM day_corr d
    FULL JOIN entries en ON en.action_id = d.action_id AND en.log_date = d.log_date
)
SELECT p.id AS parent_id, p.name AS parent_name, p.total_target,
       count(DISTINCT c.id) AS united_children,
       coalesce(sum(dq.qty), 0) AS children_achieved,
       round(coalesce(sum(dq.qty), 0) / nullif(p.total_target, 0) * 100) AS pct
  FROM public.goals p
  JOIN public.goals c
    ON c.parent_goal_id = p.id AND c.deleted_at IS NULL
   AND c.measure_type = p.measure_type AND c.unit = p.unit
  LEFT JOIN public.action_goal_links l ON l.goal_id = c.id
  LEFT JOIN public.actions a ON a.id = l.action_id
  LEFT JOIN day_qty dq ON dq.action_id = a.id
       AND dq.log_date BETWEEN l.from_date AND coalesce(l.to_date, current_date)
 WHERE p.deleted_at IS NULL
 GROUP BY p.id, p.name, p.total_target
 ORDER BY p.name;

-- (7) الكمية المحققة لكل فعل في كل أسبوع (مدخل حساب النقاط في §7.6)
WITH live AS (
  SELECT * FROM public.logs WHERE NOT voided AND deleted_at IS NULL
),
row_corr AS (
  SELECT DISTINCT ON (sid.id) sid.id AS target_id, c.quantity
    FROM live c, unnest(c.supersedes) AS sid (id)
   WHERE c.kind = 'correction' AND c.scope = 'row'
   ORDER BY sid.id, c.server_updated_at DESC, c.sync_seq DESC
),
entries AS (
  SELECT e.action_id, e.log_date, sum(coalesce(rc.quantity, e.quantity)) AS qty
    FROM live e
    LEFT JOIN row_corr rc ON rc.target_id = e.id
   WHERE e.kind = 'entry'
   GROUP BY e.action_id, e.log_date
),
day_corr AS (
  SELECT DISTINCT ON (action_id, log_date) action_id, log_date, quantity
    FROM live
   WHERE kind = 'correction' AND scope = 'day'
   ORDER BY action_id, log_date, server_updated_at DESC, sync_seq DESC
),
day_qty AS (
  SELECT coalesce(d.action_id, en.action_id) AS action_id,
         coalesce(d.log_date, en.log_date)   AS log_date,
         coalesce(d.quantity, en.qty, 0)     AS qty
    FROM day_corr d
    FULL JOIN entries en ON en.action_id = d.action_id AND en.log_date = d.log_date
)
SELECT a.id, a.name, a.measure_type, a.unit,
       date_trunc('week', dq.log_date::timestamp)::date AS week_start_iso,
       sum(dq.qty) AS qty
  FROM day_qty dq
  JOIN public.actions a ON a.id = dq.action_id
 GROUP BY a.id, a.name, a.measure_type, a.unit, 5
 ORDER BY 5 DESC, 2;

-- (8) تغطية التسجيل للعادات السلبية: أيام مسجّلة مقابل وقائع ومجموع الخصم (§12.6)
SELECT n.id, n.name, n.weight,
       count(o.id) AS days_recorded,
       count(o.id) FILTER (WHERE o.occurred) AS occurrences,
       coalesce(sum(o.weight_applied) FILTER (WHERE o.occurred), 0) AS total_deduction
  FROM public.negative_habits n
  LEFT JOIN public.negative_occurrences o ON o.negative_id = n.id AND o.deleted_at IS NULL
 WHERE n.deleted_at IS NULL
 GROUP BY n.id, n.name, n.weight
 ORDER BY n.name;
