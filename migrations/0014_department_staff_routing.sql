-- Department coverage, staff profiles and richer assignment rules.
ALTER TABLE departments ADD COLUMN IF NOT EXISTS head_user_id TEXT;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS public_contact TEXT;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS office_address TEXT;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE staff_profiles ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT '';
ALTER TABLE staff_profiles ADD COLUMN IF NOT EXISTS designation TEXT NOT NULL DEFAULT '';
ALTER TABLE staff_profiles ADD COLUMN IF NOT EXISTS work_phone TEXT;
ALTER TABLE staff_profiles ADD COLUMN IF NOT EXISTS availability TEXT NOT NULL DEFAULT 'available';
ALTER TABLE staff_profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE assignment_rules ADD COLUMN IF NOT EXISTS subcategory TEXT;
ALTER TABLE assignment_rules ADD COLUMN IF NOT EXISTS severity_min INTEGER;
ALTER TABLE assignment_rules ADD COLUMN IF NOT EXISTS severity_max INTEGER;
ALTER TABLE assignment_rules ADD COLUMN IF NOT EXISTS day_of_week INTEGER;
ALTER TABLE assignment_rules ADD COLUMN IF NOT EXISTS start_time TIME;
ALTER TABLE assignment_rules ADD COLUMN IF NOT EXISTS end_time TIME;
ALTER TABLE assignment_rules ADD COLUMN IF NOT EXISTS assignee_user_id TEXT;
CREATE TABLE IF NOT EXISTS department_wards (
 department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
 ward_id BIGINT NOT NULL REFERENCES wards(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(department_id,ward_id)
);
CREATE TABLE IF NOT EXISTS department_categories (
 department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
 category_name TEXT NOT NULL,
 subcategory TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(department_id,category_name,subcategory)
);
CREATE INDEX IF NOT EXISTS idx_department_wards_ward ON department_wards(ward_id,department_id);
CREATE INDEX IF NOT EXISTS idx_department_categories_category ON department_categories(category_name,subcategory,department_id);
