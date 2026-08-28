const app = document.querySelector('#app');
const money = n => new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 0
}).format(n);
const esc = s => String(s).replace(/[&<>'"]/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  "'": '&#39;',
  '"': '&quot;'
}[c]));

let products = [];
const image = p => p.image ? `<img class="image" src="${esc(p.image)}" alt="${esc(p.name)}">` : '<div class="image placeholder"></div>';

function catalogue() {
  const categories = ['All', ...new Set(products.map(p => p.category))];
  app.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <div class="eyebrow">Premium Fabrics Collection</div>
        <h1>Dress every moment in elegance.</h1>
        <p>Discover authentic Ankara, elegant Lace, Senator Materials, and Asoebi fabrics—chosen for beautiful occasions and confident everyday style.</p>
        <a class="button gold" href="#collection">Explore collection</a>
      </div>
    </section>
    <section class="section" id="collection">
      <div class="section-heading">
        <div>
          <div class="eyebrow">Curated for you</div>
          <h2>Our Collection</h2>
        </div>
        <span>${products.filter(p => p.available).length} styles available</span>
      </div>
      <div class="filters">${categories.map((c, i) => `<button class="filter ${i ? '' : 'active'}" data-category="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="products" id="grid"></div>
    </section>
  `;

  const draw = c => {
    const visible = products.filter(p => c === 'All' || p.category === c);
    document.querySelector('#grid').innerHTML = visible.length ? visible.map(p => `
      <article class="product-card" data-id="${p.id}">
        <div class="product-image">${image(p)}</div>
        <div class="product-info">
          <div class="product-category">${esc(p.category)}</div>
          <h3 class="product-name">${esc(p.name)}</h3>
          <div class="product-price">${money(p.price)}</div>
          <a class="button product-btn" href="/product?id=${p.id}">View details</a>
        </div>
      </article>
    `).join('') : '<div class="empty"><p>No fabrics in this category yet.</p></div>';
  };

  draw('All');
  document.querySelectorAll('.filter').forEach(b => b.onclick = () => {
    document.querySelector('.filter.active').classList.remove('active');
    b.classList.add('active');
    draw(b.dataset.category);
  });
}

function product(id) {
  const p = products.find(x => x.id === id);
  if (!p) {
    app.innerHTML = '<section class="product-view"><div class="product-grid"><div><a class="back" href="/">← Back to collection</a></div><div><h1>Product not found</h1><a class="button" href="/">Browse collection</a></div></div></section>';
    return;
  }

  app.innerHTML = `
    <section class="product-view">
      <div class="product-grid">
        <div class="product-gallery">
          <div class="product-image-large">${image(p)}</div>
          <a class="back" href="/">← Back to collection</a>
        </div>
        <div class="product-details">
          <div class="product-category">${esc(p.category)}</div>
          <h1>${esc(p.name)}</h1>
          <div class="product-price">${money(p.price)}</div>
          <p class="product-desc">${esc(p.description)}</p>
          ${p.available ? `
            <form class="order-box" id="order">
              <h2>Order via WhatsApp</h2>
              <label>Your name<input required name="name" autocomplete="name" placeholder="Enter your full name"></label>
              <label>Phone number<input required name="phone" type="tel" autocomplete="tel" placeholder="+234..."></label>
              <label>Quantity<input required name="quantity" type="number" min="1" value="1"></label>
              <label>Delivery location<textarea required name="location" placeholder="Enter your city and address"></textarea></label>
              <div class="product-cta">
                <button class="button" type="submit">Continue to WhatsApp</button>
              </div>
            </form>
          ` : `
            <div class="notice" style="padding:20px;background:#f0e8db;border-radius:8px;color:var(--muted)">
              This fabric is currently sold out. Contact us on WhatsApp to ask about similar options.
            </div>
            <div class="product-cta">
              <a class="button" target="_blank" href="https://wa.me/2348085075001?text=${encodeURIComponent(`Hi, I am interested in fabrics similar to ${p.name}.`)}">Chat on WhatsApp</a>
            </div>
          `}
        </div>
      </div>
    </section>
  `;

  const form = document.querySelector('#order');
  if (form) {
    form.onsubmit = e => {
      e.preventDefault();
      const f = new FormData(form);
      const message = `Hello Lawal Textiles, I would like to order:\n\nFabric: ${p.name}\nPrice: ${money(p.price)}\nQuantity: ${f.get('quantity')}\nName: ${f.get('name')}\nPhone: ${f.get('phone')}\nDelivery location: ${f.get('location')}`;
      window.open(`https://wa.me/2348085075001?text=${encodeURIComponent(message)}`);
    };
  }
}

fetch('/api/products')
  .then(r => r.json())
  .then(items => {
    products = items;
    new URLSearchParams(location.search).get('id') ? product(new URLSearchParams(location.search).get('id')) : catalogue();
  })
  .catch(() => app.innerHTML = '<section class="section"><div class="empty"><p>Could not load collection. Please refresh and try again.</p></div></section>');

document.querySelector('#year').textContent = new Date().getFullYear();
