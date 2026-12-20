CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  sold INTEGER NOT NULL DEFAULT 0 CHECK (sold >= 0),
  delivery_text TEXT NOT NULL DEFAULT 'Entrega ainda não configurada. Fale com a loja.'
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  product_id TEXT NOT NULL REFERENCES products(id),
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  txid TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO products (id, name, description, price_cents, stock, sold) VALUES
  ('impulsos-14x', '14x impulsos', 'Produto digital. Confira os detalhes antes de comprar.', 399, 0, 0),
  ('bot-discord', 'Bot de Discord', 'Produto digital para Discord.', 8000, 4, 1),
  ('mapa-roblox', 'Mapa de Roblox', 'Mapa digital para Roblox.', 12000, 3, 0),
  ('logo-banner', 'Logo e banner', 'Criação digital de logo e banner.', 3500, 12, 0),
  ('capa-video', 'Capa de vídeo', 'Criação digital de capa para vídeo.', 1500, 20, 0),
  ('tela-live', 'Tela para live', 'Arte digital para tela de live.', 4500, 8, 0),
  ('aula-roblox', 'Aula de Roblox Studio', 'Aula digital de Roblox Studio.', 5000, 6, 0);
