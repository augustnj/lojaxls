const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

function randomId(bytes = 16) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(data, (n) => n.toString(16).padStart(2, "0")).join("");
}

function apiBase(env) {
  return env.EFI_ENV === "production"
    ? "https://pix.api.efipay.com.br"
    : "https://pix-h.api.efipay.com.br";
}

async function efiFetch(env, path, init = {}) {
  if (!env.EFI_MTLS) throw new Error("Certificado mTLS da Efí não configurado no Worker.");
  return env.EFI_MTLS.fetch(`${apiBase(env)}${path}`, init);
}

async function efiToken(env) {
  if (!env.EFI_CLIENT_ID || !env.EFI_CLIENT_SECRET) {
    throw new Error("Credenciais de homologação da Efí não configuradas.");
  }
  const basic = btoa(`${env.EFI_CLIENT_ID}:${env.EFI_CLIENT_SECRET}`);
  const response = await efiFetch(env, "/oauth/token", {
    method: "POST",
    headers: { authorization: `Basic ${basic}`, "content-type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credentials" })
  });
  const payload = await response.json();
  if (!response.ok || !payload.access_token) throw new Error("A Efí não autorizou a aplicação.");
  return payload.access_token;
}

async function confirmPaidOrder(env, order) {
  await env.DB.batch([
    env.DB.prepare("UPDATE orders SET status = 'PAID' WHERE id = ? AND status = 'PENDING'").bind(order.id),
    env.DB.prepare("UPDATE products SET stock = stock - 1, sold = sold + 1 WHERE id = ? AND stock > 0").bind(order.product_id),
    env.DB.prepare("UPDATE orders SET status = 'DELIVERED' WHERE id = ? AND status = 'PAID'").bind(order.id)
  ]);
}

async function refreshOrder(env, order) {
  try {
    const accessToken = await efiToken(env);
    const response = await efiFetch(env, `/v2/cob/${order.txid}`, {
      headers: { authorization: `Bearer ${accessToken}` }
    });
    const charge = await response.json();
    const paidPix = Array.isArray(charge.pix) && charge.pix.some((pix) =>
      pix.txid === order.txid && Math.round(Number(pix.valor) * 100) === order.amount_cents
    );
    if (response.ok && charge.status === "CONCLUIDA" && paidPix) await confirmPaidOrder(env, order);
  } catch {
    // Uma falha temporária na consulta mantém o pedido pendente; a próxima checagem tenta novamente.
  }
}

async function routes(request, env) {
  const url = new URL(request.url);

  if (request.method === "GET" && url.pathname === "/api/products") {
    const { results } = await env.DB.prepare(
      "SELECT id, name, description, price_cents, stock, sold FROM products ORDER BY name"
    ).all();
    return json({ products: results });
  }

  if (request.method === "POST" && url.pathname === "/api/orders") {
    let body;
    try { body = await request.json(); } catch { return json({ error: "Pedido inválido." }, 400); }
    if (typeof body.productId !== "string") return json({ error: "Escolha um produto." }, 400);
    const product = await env.DB.prepare(
      "SELECT id, name, price_cents, stock FROM products WHERE id = ?"
    ).bind(body.productId).first();
    if (!product) return json({ error: "Produto não encontrado." }, 404);
    if (product.stock < 1) return json({ error: "Produto sem estoque." }, 409);

    if (!env.EFI_PIX_KEY) return json({ error: "Chave Pix da loja ainda não configurada." }, 503);
    const orderId = randomId(12);
    const token = randomId(24);
    const txid = randomId(16);
    await env.DB.prepare(
      "INSERT INTO orders (id, token, product_id, amount_cents, txid) VALUES (?, ?, ?, ?, ?)"
    ).bind(orderId, token, product.id, product.price_cents, txid).run();

    try {
      const accessToken = await efiToken(env);
      const amount = (product.price_cents / 100).toFixed(2);
      const charge = await efiFetch(env, `/v2/cob/${txid}`, {
        method: "PUT",
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({
          calendario: { expiracao: 1800 },
          valor: { original: amount },
          chave: env.EFI_PIX_KEY,
          solicitacaoPagador: `Pedido ${orderId}`
        })
      });
      const pix = await charge.json();
      if (!charge.ok || !pix.pixCopiaECola) throw new Error("Não foi possível criar a cobrança Pix.");
      return json({ orderId, token, pixCopiaECola: pix.pixCopiaECola, amountCents: product.price_cents });
    } catch (error) {
      await env.DB.prepare("DELETE FROM orders WHERE id = ? AND status = 'PENDING'").bind(orderId).run();
      return json({ error: error.message || "Falha ao criar cobrança Pix." }, 503);
    }
  }

  const orderMatch = url.pathname.match(/^\/api\/orders\/([a-f0-9]+)$/);
  if (request.method === "GET" && orderMatch) {
    const token = url.searchParams.get("token");
    let order = await env.DB.prepare(
      `SELECT o.id, o.txid, o.product_id, o.status, o.amount_cents, p.name, p.delivery_text
       FROM orders o JOIN products p ON p.id = o.product_id
       WHERE o.id = ? AND o.token = ?`
    ).bind(orderMatch[1], token || "").first();
    if (!order) return json({ error: "Pedido não encontrado." }, 404);
    if (order.status === "PENDING") {
      await refreshOrder(env, order);
      order = await env.DB.prepare(
        `SELECT o.status, o.amount_cents, p.name, p.delivery_text
         FROM orders o JOIN products p ON p.id = o.product_id WHERE o.id = ? AND o.token = ?`
      ).bind(orderMatch[1], token || "").first();
    }
    return json({ status: order.status, amountCents: order.amount_cents,
      product: order.name, delivery: order.status === "DELIVERED" ? order.delivery_text : null });
  }

  return env.ASSETS.fetch(request);
}

export default {
  fetch: routes,
  async scheduled(_event, env) {
    const { results } = await env.DB.prepare(
      "SELECT id, txid, product_id, amount_cents FROM orders WHERE status = 'PENDING' ORDER BY created_at LIMIT 10"
    ).all();
    for (const order of results) await refreshOrder(env, order);
  }
};
