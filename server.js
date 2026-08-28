const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = __dirname;
const publicDir = path.join(root, 'public');
const uploadDir = path.join(root, 'uploads');
const dataFile = path.join(root, 'data', 'products.json');
for (const folder of [publicDir, uploadDir, path.dirname(dataFile)]) fs.mkdirSync(folder, { recursive: true });

// Optional .env support so the project has no external package dependency.
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
}
const config = {
  port: Number(process.env.PORT || 3000),
  user: process.env.ADMIN_USERNAME || 'admin',
  password: process.env.ADMIN_PASSWORD || 'change-this-password',
  secret: process.env.SESSION_SECRET || 'change-this-development-secret',
  whatsapp: '2348085075001'
};
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

function readProducts() { try { return JSON.parse(fs.readFileSync(dataFile, 'utf8')); } catch { return []; } }
function writeProducts(products) { const temp = `${dataFile}.tmp`; fs.writeFileSync(temp, JSON.stringify(products, null, 2)); fs.renameSync(temp, dataFile); }
function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) { res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', ...extra }); res.end(body); }
function json(res, status, data, extra) { send(res, status, JSON.stringify(data), 'application/json; charset=utf-8', extra); }
function body(req, limit = 6 * 1024 * 1024) { return new Promise((resolve, reject) => { let chunks = [], size = 0; req.on('data', c => { size += c.length; if (size > limit) reject(Error('Upload is too large. Maximum is 6 MB.')); else chunks.push(c); }); req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject); }); }
function cookies(req) { return Object.fromEntries((req.headers.cookie || '').split(';').map(v => v.trim().split('=').map(decodeURIComponent)).filter(v => v.length === 2)); }
function signature(value) { return crypto.createHmac('sha256', config.secret).update(value).digest('base64url'); }
function session(req) { const token = cookies(req).lawal_session; if (!token) return false; const [user, expires, sig] = token.split('.'); const expected = signature(`${user}.${expires}`); return user === config.user && Number(expires) > Date.now() && sig && sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)); }
function requireAdmin(req, res) { if (!session(req)) { json(res, 401, { error: 'Please sign in to continue.' }); return false; } return true; }
function slug(text) { return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 48) || 'fabric'; }
function parseMultipart(buffer, contentType) {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i); if (!boundaryMatch) throw Error('Invalid upload request.');
  const boundary = Buffer.from(`--${boundaryMatch[1] || boundaryMatch[2]}`); const result = {};
  let start = buffer.indexOf(boundary) + boundary.length + 2;
  while (start > boundary.length + 1 && start < buffer.length) {
    const end = buffer.indexOf(boundary, start); if (end < 0) break;
    const part = buffer.subarray(start, end - 2); const split = part.indexOf(Buffer.from('\r\n\r\n'));
    if (split >= 0) { const header = part.subarray(0, split).toString(); const content = part.subarray(split + 4); const name = /name="([^"]+)"/.exec(header)?.[1]; const filename = /filename="([^"]*)"/.exec(header)?.[1]; if (name) result[name] = filename !== undefined ? { filename, mime: /Content-Type:\s*([^\r\n]+)/i.exec(header)?.[1] || '', data: content } : content.toString(); }
    start = end + boundary.length + 2;
  } return result;
}
function productFrom(fields, existing = {}) {
  const name = String(fields.name || '').trim(), category = String(fields.category || '').trim(), description = String(fields.description || '').trim();
  const price = Number(fields.price); if (!name || !category || !description || !Number.isFinite(price) || price < 0) throw Error('Name, category, description, and a valid price are required.');
  return { ...existing, name, category, description, price, available: fields.available === 'true' || fields.available === true };
}
function saveImage(file) { if (!file || !file.filename || !file.data.length) return ''; const allowed = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }; if (!allowed[file.mime] || file.data.length > 5 * 1024 * 1024) throw Error('Use a JPG, PNG, or WebP image under 5 MB.'); const filename = `${crypto.randomUUID()}${allowed[file.mime]}`; fs.writeFileSync(path.join(uploadDir, filename), file.data); return `/uploads/${filename}`; }
function staticFile(res, dir, relative) { const file = path.resolve(dir, `.${relative}`); if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return false; send(res, 200, fs.readFileSync(file), types[path.extname(file).toLowerCase()] || 'application/octet-stream'); return true; }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`); const pathname = decodeURIComponent(url.pathname);
  try {
    if (pathname.startsWith('/uploads/')) return staticFile(res, uploadDir, pathname.slice(8)) || send(res, 404, 'Not found', 'text/plain');
    if (pathname === '/api/products' && req.method === 'GET') return json(res, 200, readProducts());
    if (pathname === '/api/products' && req.method === 'POST') { if (!requireAdmin(req,res)) return; const fields = parseMultipart(await body(req), req.headers['content-type'] || ''); const product = productFrom(fields); product.id = `${slug(product.name)}-${crypto.randomBytes(3).toString('hex')}`; product.image = saveImage(fields.image); const items = readProducts(); items.unshift(product); writeProducts(items); return json(res, 201, product); }
    const productMatch = pathname.match(/^\/api\/products\/([a-z0-9-]+)$/);
    if (productMatch && req.method === 'PUT') { if (!requireAdmin(req,res)) return; const fields = parseMultipart(await body(req), req.headers['content-type'] || ''); const items = readProducts(); const index = items.findIndex(p => p.id === productMatch[1]); if (index < 0) return json(res, 404, {error:'Product not found.'}); const updated = productFrom(fields, items[index]); const image = saveImage(fields.image); if (image) updated.image = image; items[index] = updated; writeProducts(items); return json(res, 200, updated); }
    if (productMatch && req.method === 'DELETE') { if (!requireAdmin(req,res)) return; const items = readProducts(); const index = items.findIndex(p => p.id === productMatch[1]); if (index < 0) return json(res, 404, {error:'Product not found.'}); const [removed] = items.splice(index, 1); writeProducts(items); if (removed.image) { const file = path.join(uploadDir, path.basename(removed.image)); if (fs.existsSync(file)) fs.unlinkSync(file); } return json(res, 200, {ok:true}); }
    if (pathname === '/api/login' && req.method === 'POST') { const credentials = JSON.parse((await body(req, 100000)).toString()); if (credentials.username !== config.user || credentials.password !== config.password) return json(res, 401, {error:'Incorrect username or password.'}); const expires = Date.now() + 86400000; const value = `${config.user}.${expires}`; return json(res, 200, {ok:true}, { 'Set-Cookie': `lawal_session=${encodeURIComponent(`${value}.${signature(value)}`)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400` }); }
    if (pathname === '/api/logout' && req.method === 'POST') return json(res, 200, {ok:true}, { 'Set-Cookie': 'lawal_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' });
    if (pathname === '/api/session' && req.method === 'GET') return json(res, 200, {authenticated:session(req)});
    if (pathname === '/admin') return staticFile(res, publicDir, '/admin.html') || send(res, 404, 'Not found', 'text/plain');
    if (pathname === '/' || pathname === '/product') return staticFile(res, publicDir, '/index.html') || send(res, 404, 'Not found', 'text/plain');
    if (staticFile(res, publicDir, pathname)) return;
    send(res, 404, 'Not found', 'text/plain');
  } catch (error) { console.error(error); json(res, 400, {error:error.message || 'Something went wrong.'}); }
});
server.listen(config.port, () => console.log(`Lawal Textiles is running at http://localhost:${config.port}`));
