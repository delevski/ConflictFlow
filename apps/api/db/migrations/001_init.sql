-- Run after CREATE EXTENSION postgis; (Supabase: enable in SQL editor once)
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS event_types (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  icon TEXT,
  color TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type_id INTEGER NOT NULL REFERENCES event_types(id),
  title TEXT NOT NULL,
  description TEXT,
  occurred_at TIMESTAMPTZ NOT NULL,
  source TEXT,
  external_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  geom GEOGRAPHY(Point, 4326) NOT NULL,
  CONSTRAINT events_source_external_unique UNIQUE (source, external_id)
);

CREATE INDEX IF NOT EXISTS idx_events_geom ON events USING GIST ((geom::geometry));
CREATE INDEX IF NOT EXISTS idx_events_occurred ON events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_type ON events (type_id);

CREATE TABLE IF NOT EXISTS event_paths (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  altitude_m DOUBLE PRECISION,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  geom GEOMETRY(LineString, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_event_paths_geom ON event_paths USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_event_paths_event ON event_paths (event_id);

CREATE TABLE IF NOT EXISTS map_annotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by TEXT NOT NULL,
  style JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  geom GEOMETRY(Geometry, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_map_annotations_geom ON map_annotations USING GIST (geom);

CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('user', 'moderator', 'admin'))
);

INSERT INTO event_types (code, label, icon, color, metadata) VALUES
  ('air_strike', 'Air strike', 'explosion', '#ef4444', '{}'),
  ('maritime', 'Maritime', 'ship', '#3b82f6', '{}'),
  ('missile', 'Missile / trajectory', 'rocket', '#f97316', '{}'),
  ('ground', 'Ground movement', 'military', '#22c55e', '{}'),
  ('political', 'Political / diplomatic', 'flag', '#a855f7', '{}')
ON CONFLICT (code) DO NOTHING;
