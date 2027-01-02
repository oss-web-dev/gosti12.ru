import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const indexFile = path.join(root, 'index.html');

function readToken() {
  if (process.env.NUXT_PUBLIC_API_TOKEN) return process.env.NUXT_PUBLIC_API_TOKEN.trim();
  for (const envFile of [
    path.join(root, '.env'),
    path.resolve(root, '../gosti12-frontend/.env'),
    path.resolve(root, '../gosti12-crm/.env'),
  ]) {
    if (!fs.existsSync(envFile)) continue;
    const line = fs.readFileSync(envFile, 'utf8').split(/\r?\n/)
      .find((l) => l.startsWith('NUXT_PUBLIC_API_TOKEN='));
    if (line) return line.slice('NUXT_PUBLIC_API_TOKEN='.length).trim();
  }
  throw new Error('NUXT_PUBLIC_API_TOKEN not found in env or .env files');
}

const apiBase = (process.env.NUXT_PUBLIC_API_BASE_URL || 'https://api.gosti12.ru').replace(/\/+$/, '');
const channelId = process.env.NUXT_PUBLIC_CHANNEL_ID || 'gosti';
const token = readToken();

const response = await fetch(`${apiBase}/api/gateway`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  },
  body: JSON.stringify({ type: 'getMenu', body: { channelId } }),
});

const json = await response.json();
if (!response.ok || !json.ok || !json.result) {
  throw new Error(`getMenu failed: HTTP ${response.status} ${json.error || ''}`.trim());
}

const products = json.result.categories.flatMap((category) => category.products);
let html = fs.readFileSync(indexFile, 'utf8');
const re = /(<span class="dish-price" data-price-product="([^"]+)">)([^<]*)(<\/span>)/g;
let updated = 0;

html = html.replace(re, (match, open, slug, oldValue, close) => {
  const product = products.find((p) => p.slug === slug);
  const price = Number(product?.variants?.[0]?.price);
  if (!product || !Number.isFinite(price)) {
    throw new Error(`Product "${slug}" not found in API menu`);
  }
  const formatted = `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(price)} ₽`.replace(/\u00A0/g, ' ');
  updated++;
  console.log(`[price] ${slug}: ${oldValue} -> ${formatted}`);
  return `${open}${formatted}${close}`;
});

if (!updated) throw new Error('No price placeholders found in index.html');
fs.writeFileSync(indexFile, html);
