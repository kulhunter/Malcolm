import { readFileSync, existsSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('../index.html');
const app = read('../app.js');
const channels = JSON.parse(read('../data/channels.json'));
const malcolm = JSON.parse(read('../data/malcolm.json'));
const sitemap = read('../sitemap.xml');

const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]);
const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
if (duplicates.length) throw new Error('IDs HTML duplicados: ' + [...new Set(duplicates)].join(', '));

const missing = [...app.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)]
  .map((match) => match[1])
  .filter((id) => !ids.includes(id));
if (missing.length) throw new Error('El JS consulta IDs inexistentes: ' + [...new Set(missing)].join(', '));

if (!Array.isArray(channels.channels) || channels.channels.length < 1) {
  throw new Error('La base de canales está vacía o tiene un formato inválido.');
}
if (!Array.isArray(malcolm) || malcolm.length < 1) {
  throw new Error('El catálogo de Malcolm está vacío o tiene un formato inválido.');
}
if (!html.includes('id="live-video"') || !html.includes('id="channel-drawer"') || !html.includes('id="channel-list"')) {
  throw new Error('Falta el reproductor en vivo o el listado lateral de canales.');
}
if (html.includes('hero-live-video') || html.includes('initHeroLiveStream')) {
  throw new Error('Se detectó el reproductor HLS duplicado del hero.');
}
for (const route of ['martes-de-pololeo/index.html', 'martes-de-pololeo/24-7/index.html']) {
  if (!existsSync(new URL('../' + route, import.meta.url))) {
    throw new Error('Falta la ruta ' + route);
  }
}
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
if (new Set(sitemapUrls).size !== sitemapUrls.length) {
  throw new Error('El sitemap contiene URLs duplicadas.');
}
for (const route of ['https://teve.cl/martes-de-pololeo/', 'https://teve.cl/martes-de-pololeo/24-7/']) {
  if (!sitemapUrls.includes(route)) throw new Error('Falta en sitemap: ' + route);
}

const seoPages = [
  ['index.html', 'https://teve.cl/'],
  ['privacidad.html', 'https://teve.cl/privacidad.html'],
  ['terminos.html', 'https://teve.cl/terminos.html'],
  ['dmca.html', 'https://teve.cl/dmca.html'],
  ['contacto.html', 'https://teve.cl/contacto.html'],
  ['tv-chile-en-vivo/index.html', 'https://teve.cl/tv-chile-en-vivo/'],
  ['canales-de-cine-24-7/index.html', 'https://teve.cl/canales-de-cine-24-7/'],
  ['canales-de-musica-en-vivo/index.html', 'https://teve.cl/canales-de-musica-en-vivo/'],
  ['martes-de-pololeo/index.html', 'https://teve.cl/martes-de-pololeo/'],
  ['martes-de-pololeo/24-7/index.html', 'https://teve.cl/martes-de-pololeo/24-7/'],
  ['for-ai/index.html', 'https://teve.cl/for-ai/']
];
const sitemapSet = new Set(sitemapUrls);
for (const [file, expectedCanonical] of seoPages) {
  const page = read('../' + file);
  const canonicalTags = [...page.matchAll(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi)];
  if (canonicalTags.length !== 1) {
    throw new Error(file + ': debe tener exactamente un canonical; encontrados ' + canonicalTags.length);
  }
  const canonical = canonicalTags[0][0].match(/href=["']([^"']+)["']/i)?.[1];
  if (canonical !== expectedCanonical) {
    throw new Error(file + ': canonical incorrecto. Esperado ' + expectedCanonical + ', recibido ' + canonical);
  }
  if (!/<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*index[^"']*follow/i.test(page)) {
    throw new Error(file + ': falta una directiva robots index,follow explícita.');
  }
  if (!sitemapSet.has(expectedCanonical)) {
    throw new Error('Falta en sitemap la página canónica: ' + expectedCanonical);
  }
}
for (const url of sitemapUrls) {
  if (!/^https:\/\/teve\.cl\//.test(url) || /[?#]/.test(url) || url.includes('www.teve.cl')) {
    throw new Error('URL no canónica en sitemap: ' + url);
  }
}
const robots = read('../robots.txt');
if (!robots.includes('Sitemap: https://teve.cl/sitemap.xml')) {
  throw new Error('robots.txt no declara el sitemap canónico.');
}

console.log('OK: ' + channels.channels.length + ' canales, ' + malcolm.length + ' episodios, ' + ids.length + ' IDs únicos y rutas principales presentes.');
