import { readFileSync, existsSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('../index.html');
const app = read('../app.js');
const channels = JSON.parse(read('../data/channels.json'));
const malcolm = JSON.parse(read('../data/malcolm.json'));
const sitemap = read('../sitemap.xml');

const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]);
const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
if (duplicates.length) throw new Error(\`IDs HTML duplicados: \${[...new Set(duplicates)].join(', ')}\`);

const missing = [...app.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)]
  .map((match) => match[1])
  .filter((id) => !ids.includes(id));
if (missing.length) throw new Error(\`El JS consulta IDs inexistentes: \${[...new Set(missing)].join(', ')}\`);

if (!Array.isArray(channels.channels) || channels.channels.length < 1) {
  throw new Error('La base de canales está vacía o tiene un formato inválido.');
}
if (!Array.isArray(malcolm) || malcolm.length < 1) {
  throw new Error('El catálogo de Malcolm está vacío o tiene un formato inválido.');
}
if (!html.includes('id="live-video"') || !html.includes('id="vod-video"')) {
  throw new Error('Falta uno de los reproductores principales.');
}
if (html.includes('hero-live-video') || html.includes('initHeroLiveStream')) {
  throw new Error('Se detectó el reproductor HLS duplicado del hero.');
}
for (const route of ['martes-de-pololeo/index.html', 'martes-de-pololeo/24-7/index.html']) {
  if (!existsSync(new URL(\`../\${route}\`, import.meta.url))) {
    throw new Error(\`Falta la ruta \${route}\`);
  }
}
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
if (new Set(sitemapUrls).size !== sitemapUrls.length) {
  throw new Error('El sitemap contiene URLs duplicadas.');
}
for (const route of ['https://teve.cl/martes-de-pololeo/', 'https://teve.cl/martes-de-pololeo/24-7/']) {
  if (!sitemapUrls.includes(route)) throw new Error(\`Falta en sitemap: \${route}\`);
}
console.log(\`OK: \${channels.channels.length} canales, \${malcolm.length} episodios, \${ids.length} IDs únicos y rutas principales presentes.\`);
