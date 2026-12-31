// Öffnet jede Seite im echten Browser: kein seitliches Scrollen, keine Fehler, keine fremden Abrufe,
// WCAG 2.2 AA mit axe, und ein Tastaturdurchlauf, bei dem man die Auswahl immer sieht.
import { chromium } from 'playwright-core';
import { AxeBuilder } from '@axe-core/playwright';
import { bericht, dateien, starteServer } from './hilfen.mjs';

const b = bericht('Browser');
const seiten = await dateien('.html');
const { adresse, schliessen } = await starteServer();
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });

/** Aussehen des fokussierten Elements, mit und ohne Fokus. Null, wenn nichts fokussiert ist. */
const fokus = () => {
  const e = document.activeElement;
  if (!e || e === document.body || e === document.documentElement) return null;
  const s = getComputedStyle(e);
  const durchsichtig = (f) => f === 'transparent' || /, 0\)$/.test(f);
  const bild = () => [s.borderColor, s.boxShadow, s.backgroundColor].join('|');
  const rahmen = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && !durchsichtig(s.outlineColor);
  const mit = bild();
  const name = (e.getAttribute('aria-label') || e.textContent.trim() || e.name || e.id || e.tagName).replace(/\s+/g, ' ').slice(0, 40);
  const nummer = [...document.querySelectorAll('*')].indexOf(e);
  let anders = false;
  if (!rahmen) {
    e.style.transition = 'none';
    const vorher = bild();
    e.blur();
    anders = bild() !== vorher || mit !== vorher;
    e.focus({ preventScroll: true });
  }
  return { name, nummer, sichtbar: rahmen || anders };
};

for (const seite of seiten) {
  for (const [breite, hoehe] of [[320, 640], [390, 844], [1280, 800]]) {
    const ort = `${seite} (${breite} Pixel)`;
    // Bewegung ist reduziert, damit nichts mitten im Einblenden gemessen wird.
    const kontext = await browser.newContext({ viewport: { width: breite, height: hoehe }, reducedMotion: 'reduce' });
    const fenster = await kontext.newPage();
    fenster.on('pageerror', (f) => b.melde(ort, `Skriptfehler: ${f.message}`));
    fenster.on('console', (m) => m.type() === 'error' && /Content Security Policy/i.test(m.text()) && b.melde(ort, m.text()));
    await fenster.route((u) => !u.href.startsWith(adresse) && u.protocol.startsWith('http'), (r) => { b.melde(ort, `Abruf nach aussen: ${r.request().url()}`); return r.abort(); });
    fenster.on('response', (a) => a.status() >= 400 && b.melde(ort, `fehlt: ${a.url().replace(adresse, '')}`));
    await fenster.goto(`${adresse}/${seite}`, { waitUntil: 'load' });
    await fenster.evaluate(() => document.fonts.ready);

    const zuBreit = await fenster.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (zuBreit > 0) b.melde(ort, `${zuBreit} Pixel zu breit`);

    const titel = await fenster.locator('h1:visible').count();
    if (titel !== 1) b.melde(ort, `${titel} sichtbare Hauptüberschriften, erwartet genau eine`);

    const { violations } = await new AxeBuilder({ page: fenster }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    for (const v of violations) b.melde(ort, `${v.id}: ${v.help} (${v.nodes.length} Stellen, ${v.nodes[0].target.join(' ')})`);

    if (breite !== 320) {
      await fenster.evaluate(() => scrollTo(0, 0));
      const besucht = new Set();
      for (let i = 0; i < 400; i += 1) {
        await fenster.keyboard.press('Tab');
        const f = await fenster.evaluate(fokus);
        if (!f || besucht.has(f.nummer)) break;
        besucht.add(f.nummer);
        if (!f.sichtbar) b.melde(ort, `Tastaturauswahl nicht sichtbar: ${f.name}`);
      }
      if (!besucht.size) b.melde(ort, 'mit der Tastatur ist nichts erreichbar');
    }
    await kontext.close();
  }

  // Ohne JavaScript bleibt die Hauptüberschrift lesbar.
  const kontext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const fenster = await kontext.newPage();
  await fenster.goto(`${adresse}/${seite}`);
  if (!(await fenster.locator('h1').first().isVisible())) b.melde(seite, 'Hauptüberschrift ohne JavaScript unsichtbar');
  await kontext.close();
}

await browser.close();
await schliessen();
b.schliesse(`${seiten.length} Seiten auf drei Breiten`);
