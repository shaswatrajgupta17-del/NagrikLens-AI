CREATE TABLE IF NOT EXISTS municipalities (
 id BIGSERIAL PRIMARY KEY,
 code TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL,
 city TEXT NOT NULL,
 state TEXT NOT NULL,
 country TEXT NOT NULL DEFAULT 'India',
 timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
 authority_label TEXT NOT NULL DEFAULT '',
 boundary_source TEXT NOT NULL DEFAULT '',
 data_status TEXT NOT NULL DEFAULT 'reference_only',
 integration_status TEXT NOT NULL DEFAULT 'not_connected',
 active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE wards ADD COLUMN IF NOT EXISTS municipality_id BIGINT REFERENCES municipalities(id) ON DELETE SET NULL;
INSERT INTO municipalities(code,name,city,state,country,timezone,authority_label,boundary_source,data_status,integration_status)
VALUES('PUNE-REFERENCE','Pune civic reference area','Pune','Maharashtra','India','Asia/Kolkata','Pune Municipal Corporation · reference jurisdiction only','Existing Pune ward-office GeoJSON and directory bundled with NagrikLens','reference_only','not_connected')
ON CONFLICT(code) DO NOTHING;
UPDATE wards SET municipality_id=(SELECT id FROM municipalities WHERE code='PUNE-REFERENCE') WHERE municipality_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_wards_municipality ON wards(municipality_id,code);
