// Database schema. Plain Postgres DDL that runs on both PGlite and real Postgres.
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  name text NOT NULL DEFAULT '',
  email_verified_at timestamptz,
  session_version integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS email_verifications (
  id text PRIMARY KEY,
  email text NOT NULL,
  code_hash text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('signup', 'reset')),
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  data jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS email_verifications_lookup_idx
  ON email_verifications(email, purpose, sent_at DESC);

CREATE TABLE IF NOT EXISTS profiles (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  address text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT 'Bengaluru',
  lat double precision,
  lng double precision,
  diet text NOT NULL DEFAULT 'veg',
  allergens text[] NOT NULL DEFAULT '{}',
  budget double precision NOT NULL DEFAULT 500,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api_tokens (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text UNIQUE NOT NULL,
  label text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS restaurants (
  id text PRIMARY KEY,
  name text NOT NULL,
  city text NOT NULL,
  cuisine text NOT NULL,
  description text NOT NULL DEFAULT '',
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  rating double precision NOT NULL,
  open_hours text NOT NULL DEFAULT '09:00-23:00',
  is_open boolean NOT NULL DEFAULT true,
  price_band integer NOT NULL DEFAULT 2
);

CREATE TABLE IF NOT EXISTS dishes (
  id text PRIMARY KEY,
  restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  veg_type text NOT NULL,
  jain_friendly boolean NOT NULL DEFAULT false,
  spice_level integer NOT NULL DEFAULT 0,
  allergens text[] NOT NULL DEFAULT '{}',
  price double precision NOT NULL,
  prep_minutes integer NOT NULL DEFAULT 20,
  rating double precision NOT NULL DEFAULT 4
);
CREATE INDEX IF NOT EXISTS dishes_restaurant_idx ON dishes(restaurant_id);

CREATE TABLE IF NOT EXISTS carts (
  id text PRIMARY KEY,
  user_id text UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text REFERENCES restaurants(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cart_items (
  id bigserial PRIMARY KEY,
  cart_id text NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES dishes(id),
  quantity integer NOT NULL,
  UNIQUE (cart_id, dish_id)
);

CREATE TABLE IF NOT EXISTS confirmations (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_hash text NOT NULL,
  total double precision NOT NULL,
  address text,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  order_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS confirmations_user_idx ON confirmations(user_id);

CREATE TABLE IF NOT EXISTS orders (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL,
  restaurant_name text NOT NULL,
  status text NOT NULL,
  subtotal double precision NOT NULL,
  delivery_fee double precision NOT NULL,
  tax double precision NOT NULL,
  total double precision NOT NULL,
  address text NOT NULL,
  eta_minutes integer NOT NULL DEFAULT 30,
  items jsonb NOT NULL,
  idempotency_key text,
  confirmation_id text,
  placed_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS orders_user_idem_idx
  ON orders(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders(user_id, placed_at DESC);

CREATE TABLE IF NOT EXISTS order_events (
  id bigserial PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  note text
);

CREATE TABLE IF NOT EXISTS conversations (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  state jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id bigserial PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages(conversation_id);

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (bucket_key, window_start)
);
CREATE INDEX IF NOT EXISTS rate_limit_buckets_expires_idx ON rate_limit_buckets(expires_at);
`;
