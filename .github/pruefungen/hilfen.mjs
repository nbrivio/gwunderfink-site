// Gemeinsame Hilfen: Dateien finden, Befunde sammeln, Website lokal ausliefern.
import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { extname, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const wurzel = resolve(fileURLToPath(new URL('../..', import.meta.url)));

/** Alle ausgelieferten Dateien mit dieser Endung, relativ zur Website. Versteckte Ordner gehören nicht dazu. */
export async function dateien(endung, ordner = wurzel) {
  const gefunden = [];
  for (const e of await readdir(ordner, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const pfad = join(ordner, e.name);
    if (e.isDirectory()) gefunden.push(...(await dateien(endung, pfad)));
    else if (e.name.endsWith(endung)) gefunden.push(relative(wurzel, pfad));
  }
  return gefunden.sort();
}

export function bericht(name) {
  const befunde = new Set();
  return {
    melde: (ort, text) => befunde.add(`  ${ort}: ${text}`),
    schliesse(zusatz) {
      if (befunde.size) {
        console.error(`✗ ${name}: ${befunde.size} Befund(e)\n${[...befunde].join('\n')}`);
        process.exit(1);
      }
      console.log(`✓ ${name} (${zusatz})`);
    },
  };
}

const arten = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.mp4': 'video/mp4' };

export async function starteServer() {
  const server = createServer(async (anfrage, antwort) => {
    try {
      let datei = join(wurzel, normalize(decodeURIComponent(new URL(anfrage.url, 'http://lokal').pathname)));
      if (datei !== wurzel && !datei.startsWith(wurzel + sep)) throw new Error('ausserhalb');
      if ((await stat(datei)).isDirectory()) datei = join(datei, 'index.html');
      const inhalt = await readFile(datei);
      antwort.writeHead(200, { 'Content-Type': arten[extname(datei)] ?? 'application/octet-stream' });
      antwort.end(inhalt);
    } catch {
      antwort.writeHead(404, { 'Content-Type': arten['.html'] });
      antwort.end('Nicht gefunden');
    }
  });
  await new Promise((fertig) => server.listen(0, '127.0.0.1', fertig));
  return { adresse: `http://127.0.0.1:${server.address().port}`, schliessen: () => new Promise((fertig) => server.close(fertig)) };
}
