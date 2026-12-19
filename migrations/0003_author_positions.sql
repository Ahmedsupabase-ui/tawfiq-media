-- Add bilingual job titles and explicit ordering to public editorial team members.
ALTER TABLE authors ADD COLUMN position_ar TEXT;
ALTER TABLE authors ADD COLUMN position_fr TEXT;
ALTER TABLE authors ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 1000;
