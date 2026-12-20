const money = (cents) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const productsEl = document.querySelector('#products');
const notice = document.querySelector('#notice');
const dialog = document.querySelector('#checkout');
const content = document.querySelector('#checkout-content');
let products = [];

async function loadProducts() {
  try {
    const response = await fetch('/api/products');
    if (!response.ok) throw new Error();
    ({ products } = await response.json());
    document.querySelector('#sales').textContent = products.reduce((n, p) => n + p.sold, 0).toLocaleString('pt-BR');
    document.querySelector('#product-count').textContent = products.length;
    document.querySelector('#stock').textContent = products.reduce((n, p) => n + p.stock, 0).toLocaleString('pt-BR');
    productsEl.innerHTML = products.map((p) => `
      <article class="product">
        <span class="tag">Produto digital</span><h3>${escapeHtml(p.name)}</h3>
        <p>${escapeHtml(p.description)}</p>
        <div class="buy-row"><span class="price">${money(p.price_cents)}</span>
        <button class="buy" data-product="${escapeHtml(p.id)}" ${p.stock < 1 ? 'disabled' : ''}>${p.stock < 1 ? 'Esgotado' : 'Comprar'}</button></div>
      </article>`).join('');
    productsEl.querySelectorAll('[data-product]').forEach((button) => button.addEventListener('click', () => startCheckout(button.dataset.product)));
  } catch {
    notice.textContent = 'A loja ainda precisa ser configurada no Cloudflare para carregar os produtos.';
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function startCheckout(productId) {
  const product = products.find((item) => item.id === productId);
  if (!product) return;
  document.querySelector('#checkout-title').textContent = `Pedido: ${product.name}`;
  content.innerHTML = '<p class="muted">Criando cobrança Pix segura…</p>';
  dialog.showModal();
  try {
    const response = await fetch('/api/orders', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ productId })
    });
    const order = await response.json();
    if (!response.ok) throw new Error(order.error || 'Não foi possível criar a cobrança.');
    content.innerHTML = `<p>Valor: <strong>${money(order.amountCents)}</strong></p><p class="muted">Copie o código Pix no app do seu banco. A entrega aparece aqui após a Efí confirmar o pagamento.</p><textarea class="pix-code" readonly></textarea><button class="copy">Copiar Pix</button><p class="muted" id="payment-status">Aguardando confirmação…</p>`;
    content.querySelector('.pix-code').value = order.pixCopiaECola;
    content.querySelector('.copy').addEventListener('click', async () => {
      await navigator.clipboard.writeText(order.pixCopiaECola);
      content.querySelector('.copy').textContent = 'Copiado';
    });
    const timer = setInterval(async () => {
      if (!dialog.open) return clearInterval(timer);
      try {
        const check = await fetch(`/api/orders/${order.orderId}?token=${encodeURIComponent(order.token)}`);
        const state = await check.json();
        if (state.status === 'DELIVERED') {
          clearInterval(timer);
          content.innerHTML = `<p><strong>Pagamento confirmado!</strong></p><p>${escapeHtml(state.delivery || 'Entrega pendente de configuração.')}</p>`;
          loadProducts();
        }
      } catch {}
    }, 5000);
  } catch (error) {
    content.innerHTML = `<p class="muted">${escapeHtml(error.message)}</p>`;
  }
}

document.querySelector('#close-dialog').addEventListener('click', () => dialog.close());
loadProducts();
