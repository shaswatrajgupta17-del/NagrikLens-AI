-- Reviewer feedback is visible only to the submitting resident and authorised staff.
ALTER TABLE mission_submissions ADD COLUMN IF NOT EXISTS review_note TEXT NOT NULL DEFAULT '';
