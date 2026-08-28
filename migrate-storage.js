const fs = require('fs');
const path = require('path');
const { put } = require('@vercel/blob');

const root = __dirname;
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
}

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
if (!supabaseUrl || !supabaseKey || !blobToken) throw Error('Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and BLOB_READ_WRITE_TOKEN first.');

const productsFile = path.join(root, 'data', 'products.json');
const uploadDir = path.join(root, 'uploads');
const products = JSON.parse(fs.readFileSync(productsFile, 'utf8'));

async function request(endpoint, options = {}) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${endpoint}`, {
    ...options,
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      'Content-Type': 'application/json',
      ...options.headers
    }
  });
  if (!response.ok) throw Error(`Supabase request failed (${response.status}): ${await response.text()}`);
  return response.status === 204 ? null : response.json();
}

async function uploadImage(image) {
  if (!image || image.startsWith('http')) return image || '';
  const file = path.join(root, image.replace(/^\//, '').replaceAll('/', path.sep));
  if (!fs.existsSync(file)) throw Error(`Image file not found: ${file}`);
  const extension = path.extname(file).toLowerCase();
  const mime = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }[extension];
  if (!mime) throw Error(`Unsupported image type: ${extension}`);
  const blob = await put(`products/${path.basename(file)}`, fs.readFileSync(file), { access: 'private', contentType: mime, token: blobToken, addRandomSuffix: true });
  return `/api/blob?url=${encodeURIComponent(blob.url)}`;
}

(async () => {
  const rows = [];
  for (const product of products) {
    const row = { ...product, image: await uploadImage(product.image) };
    rows.push(row);
    console.log(`Prepared ${product.name}`);
  }
  await request('products?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(rows) });
  console.log(`Migrated ${rows.length} product(s) to Supabase and Vercel Blob.`);
})().catch(error => { console.error(error.message); process.exitCode = 1; });
