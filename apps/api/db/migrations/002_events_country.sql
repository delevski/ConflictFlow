-- Country column for analytics; additional event types; index for daily rollups

ALTER TABLE events ADD COLUMN IF NOT EXISTS country_code TEXT;

CREATE INDEX IF NOT EXISTS idx_events_country ON events (country_code)
  WHERE country_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_events_occurred_day ON events ((occurred_at::date));

INSERT INTO event_types (code, label, icon, color, metadata) VALUES
  ('ballistic_missile', 'Ballistic missile', 'rocket', '#ea580c', '{}'),
  ('tank_movement', 'Tank / armor movement', 'military', '#15803d', '{}')
ON CONFLICT (code) DO NOTHING;
