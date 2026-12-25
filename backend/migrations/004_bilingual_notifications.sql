-- Bilingual notifications and group history (English columns, French kept for legacy rows).
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title_en text;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS message_en text;
ALTER TABLE group_events ADD COLUMN IF NOT EXISTS message_en text;
