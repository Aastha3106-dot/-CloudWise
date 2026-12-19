CREATE TABLE IF NOT EXISTS cloudwise_scenarios (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  input JSONB NOT NULL CHECK (jsonb_typeof(input) = 'object'),
  estimate JSONB NOT NULL CHECK (jsonb_typeof(estimate) = 'object')
);

CREATE INDEX IF NOT EXISTS cloudwise_scenarios_created_at_idx
  ON cloudwise_scenarios (created_at DESC);
