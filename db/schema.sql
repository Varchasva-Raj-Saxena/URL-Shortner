CREATE TABLE IF NOT EXISTS urls (
  id BIGSERIAL PRIMARY KEY,
  alias VARCHAR(8) NOT NULL UNIQUE,
  long_url TEXT NOT NULL,
  stats_token_hash CHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  CONSTRAINT alias_format CHECK (alias ~ '^[A-Za-z0-9]{1,8}$')
);
CREATE INDEX IF NOT EXISTS urls_expiration_idx ON urls (expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS clicks (
  id BIGSERIAL PRIMARY KEY,
  url_id BIGINT NOT NULL REFERENCES urls(id) ON DELETE CASCADE,
  clicked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address INET,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS clicks_url_time_idx ON clicks (url_id, clicked_at DESC);
