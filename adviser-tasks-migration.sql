-- To Do List task manager for adviser dashboard
-- Run in Supabase SQL Editor

CREATE TABLE IF NOT EXISTS adviser_tasks (
  id          UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
  adviser_id  UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title       TEXT        NOT NULL,
  completed   BOOLEAN     DEFAULT FALSE,
  priority    TEXT        DEFAULT 'MEDIUM' CHECK (priority IN ('LOW','MEDIUM','HIGH')),
  due_date    DATE,
  created_at  TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE adviser_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "advisers manage own tasks" ON adviser_tasks;
CREATE POLICY "advisers manage own tasks"
  ON adviser_tasks FOR ALL TO authenticated
  USING  (adviser_id = auth.uid())
  WITH CHECK (adviser_id = auth.uid());

-- Verify
SELECT 'adviser_tasks' AS tbl, count(*) FROM adviser_tasks;
