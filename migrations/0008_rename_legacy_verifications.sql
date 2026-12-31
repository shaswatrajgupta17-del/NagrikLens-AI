-- Rename NagrikLens' legacy WardQuest verification table before enabling platform-managed auth.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema=current_schema()
       AND table_name='verifications'
       AND column_name='mission_id'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema=current_schema()
       AND table_name='mission_verifications'
  ) THEN
    ALTER TABLE verifications RENAME TO mission_verifications;
  END IF;
END $$;
