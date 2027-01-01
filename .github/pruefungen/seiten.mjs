// Liest jede Seite: Kopfangaben, Überschriften, Bilder, Verweise, Texte, strukturierte Daten, Sitemap.
// Dazu die Stylesheets: Eine Farbe, die nirgends festgelegt ist, macht zum Beispiel den Fokusrahmen unsichtbar.
import { access, readFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import { bericht, dateien, wurzel } from './hilfen.mjs';

const b = bericht('Seiten');
const lies = (datei) => readFile(join(wurzel, datei), 'utf8');
const gibtEs = (datei) => access(join(wurzel, datei)).then(() => true, () => false);
const wert = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`))?.slice(1).find((x) => x !== undefined);
const hat = (tag, name) => new RegExp(`\\s${name}(?=[\\s=>/])`).test(tag);
const lokal = (seite, ziel) => {
  const rein = decodeURIComponent(ziel.split(/[?#]/)[0]);
  const pfad = normalize(rein.startsWith('/') ? rein.slice(1) || '.' : join(dirname(seite), rein));
  return rein.endsWith('/') || pfad === '.' ? join(pfad, 'index.html') : pfad;
};

const seiten = await dateien('.html');
const domain = (await lies('CNAME')).trim();
const titel = new Map();

for (const seite of seiten) {
  const html = (await lies(seite)).replace(/<!--[\s\S]*?-->/g, '');
  const kopf = html.slice(0, html.indexOf('</head>'));
  const metas = kopf.match(/<meta\s[^>]*>/g) ?? [];
  const meta = (name) => metas.filter((m) => [wert(m, 'name'), wert(m, 'property'), wert(m, 'http-equiv')?.toLowerCase()].includes(name)).map((m) => wert(m, 'content'))[0];
  const gesperrt = /noindex/.test(meta('robots') ?? '');

  if (!/<html[^>]*\slang="de/.test(html)) b.melde(seite, 'Sprachangabe fehlt');
  const t = kopf.match(/<title>([^<]+)<\/title>/)?.[1];
  if (!t) b.melde(seite, 'Titel fehlt');
  if (!meta('content-security-policy')) b.melde(seite, 'Sicherheitsregel (Content Security Policy) fehlt');
  if (!gesperrt) {
    if (titel.has(t)) b.melde(seite, `gleicher Titel wie ${titel.get(t)}`);
    titel.set(t, seite);
    const beschreibung = meta('description');
    if (!beschreibung) b.melde(seite, 'Beschreibung fehlt');
    else if (beschreibung.length > 160) b.melde(seite, `Beschreibung hat ${beschreibung.length} Zeichen`);
    const kanonisch = (kopf.match(/<link\s[^>]*>/g) ?? []).filter((l) => wert(l, 'rel') === 'canonical').map((l) => wert(l, 'href'))[0];
    if (!kanonisch?.startsWith(`https://${domain}/`)) b.melde(seite, `kanonische Adresse fehlt oder ist fremd: ${kanonisch}`);
  }

  for (const [, daten] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try { JSON.parse(daten); } catch { b.melde(seite, 'strukturierte Daten sind kein gültiges JSON'); }
  }

  const rumpf = html.slice(html.indexOf('<body')).replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ');
  const ohneVersteck = rumpf.replace(/<template[\s\S]*?<\/template>/g, ' ');
  if (!/<h1[\s>]/.test(ohneVersteck)) b.melde(seite, 'Hauptüberschrift fehlt');
  if (!/<main[\s>]/.test(ohneVersteck)) b.melde(seite, '<main> fehlt');

  for (const bild of rumpf.match(/<img\s[^>]*>/g) ?? []) if (!hat(bild, 'alt')) b.melde(seite, `Bild ohne Alt-Angabe: ${wert(bild, 'src')}`);

  const kennungen = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const [tag, art] of html.matchAll(/<(a|link|img|script|source|video)\s[^>]*>/g)) {
    const satz = (wert(tag, 'srcset') ?? wert(tag, 'imagesrcset') ?? '').split(',').map((s) => s.trim().split(/\s+/)[0]);
    for (const ziel of [wert(tag, 'href'), wert(tag, 'src'), wert(tag, 'poster'), ...satz].filter(Boolean)) {
      if (/^(mailto|tel|sms|data|whatsapp):/.test(ziel)) continue;
      if (/^(https?:)?\/\//.test(ziel)) {
        if (art !== 'a' && wert(tag, 'rel') !== 'canonical') b.melde(seite, `fremde Datei eingebunden: ${ziel}`);
        continue;
      }
      if (ziel.startsWith('#')) {
        if (ziel.length > 1 && !kennungen.has(ziel.slice(1))) b.melde(seite, `Sprungziel fehlt: ${ziel}`);
        continue;
      }
      const datei = lokal(seite, ziel);
      if (!(await gibtEs(datei)) && !(await gibtEs(`${datei}.html`))) b.melde(seite, `Ziel fehlt: ${ziel}`);
    }
  }

  const text = rumpf.replace(/<[^>]+>/g, ' ');
  for (const [muster, was] of [[/ß/, 'ß statt ss'], [/\s[—–]\s/, 'Gedankenstrich'], [/lorem ipsum|example\.(org|com)/i, 'Platzhalter']]) {
    const fund = text.match(muster);
    if (fund) b.melde(seite, `${was}: «${text.slice(Math.max(0, fund.index - 25), fund.index + 25).replace(/\s+/g, ' ').trim()}»`);
  }

  // Farben und Masse, die ein Stylesheet benutzt, müssen auf der Seite auch festgelegt sein.
  let stil = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
  for (const l of kopf.match(/<link\s[^>]*>/g) ?? []) {
    if (wert(l, 'rel') === 'stylesheet' && (await gibtEs(lokal(seite, wert(l, 'href'))))) stil += await lies(lokal(seite, wert(l, 'href')));
  }
  stil = stil.replace(/\/\*[\s\S]*?\*\//g, '');
  let skripte = html;
  for (const s of html.match(/<script\s[^>]*src=[^>]*>/g) ?? []) if (await gibtEs(lokal(seite, wert(s, 'src')))) skripte += await lies(lokal(seite, wert(s, 'src')));
  for (const [, name] of stil.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)) {
    if (!new RegExp(`${name}\\s*:`).test(stil) && !new RegExp(`${name}(?![\\w-])`).test(skripte.replace(/<style[\s\S]*?<\/style>/g, ''))) b.melde(seite, `Variable ${name} ist nirgends festgelegt`);
  }
}

const sitemap = await lies('sitemap.xml');
for (const [, adresse] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  const u = new URL(adresse);
  if (u.hostname !== domain) b.melde('sitemap.xml', `fremde Adresse: ${adresse}`);
  const datei = lokal('index.html', u.pathname);
  if (!(await gibtEs(datei)) && !(await gibtEs(`${datei}.html`))) b.melde('sitemap.xml', `Seite fehlt: ${adresse}`);
}
if (!(await lies('robots.txt')).includes('Sitemap:')) b.melde('robots.txt', 'Verweis auf die Sitemap fehlt');

// Kurzfassung und Produktbegriffe für Suchmaschinen und Assistenten.
if (!(await gibtEs('llms.txt'))) b.melde('llms.txt', 'Datei fehlt');
else {
  const text = await lies('llms.txt');
  if (!/^# \S.*\n\n> \S/.test(text)) b.melde('llms.txt', 'beginnt nicht mit Name und Kurzbeschrieb');
  if (/ß|\s[—–]\s/.test(text)) b.melde('llms.txt', 'ß oder Gedankenstrich');
  for (const [, adresse] of text.matchAll(/\]\((https?:[^)]+)\)/g)) {
    const u = new URL(adresse);
    if (u.hostname === domain && !(await gibtEs(lokal('index.html', u.pathname)))) b.melde('llms.txt', `Seite fehlt: ${adresse}`);
  }
}
{
  const html = await lies('index.html');
  const knoten = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)].flatMap(([, d]) => { try { const j = JSON.parse(d); return j['@graph'] ?? [j]; } catch { return []; } });
  const begriffe = [...new Set(knoten.flatMap((k) => [k.knowsAbout ?? [], k.keywords ?? []].flat()))];
  const sichtbar = html.replace(/<(script|style|template)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').toLowerCase();
  if (begriffe.length < 2) b.melde('index.html', 'Produktbegriffe fehlen in den strukturierten Daten (knowsAbout oder keywords)');
  for (const wort of begriffe) if (!sichtbar.includes(wort.toLowerCase())) b.melde('index.html', `Produktbegriff steht nicht auf der Startseite: ${wort}`);
}

// Kontakt für Sicherheitsmeldungen (RFC 9116). Das Ablaufdatum ist fest, darum rechtzeitig vorher melden.
const sicherheit = '.well-known/security.txt';
if (!(await gibtEs(sicherheit))) b.melde(sicherheit, 'Datei fehlt');
else {
  const text = await lies(sicherheit);
  if (!/^Contact: (mailto:|https:)\S+$/m.test(text)) b.melde(sicherheit, 'Kontakt fehlt');
  if (!text.includes(`Canonical: https://${domain}/${sicherheit}\n`)) b.melde(sicherheit, 'Adresse passt nicht zur Domain');
  const tage = (Date.parse(text.match(/^Expires: (\S+)$/m)?.[1]) - Date.now()) / 864e5;
  if (!(tage > 30)) b.melde(sicherheit, 'läuft in weniger als 30 Tagen ab oder hat kein gültiges Ablaufdatum');
}

b.schliesse(`${seiten.length} Seiten`);
