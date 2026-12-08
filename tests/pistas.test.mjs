// Pergaminos guía (misión a los 20 s y a los 2 min si no fue a la casita de gnomos, el mar, la cima de los Andes)
// y la invitación en letra gótica (UnifrakturMaguntia) a 16 pt con el instructivo a 10 pt.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { serve, openGame, frameStats, ROOT } from '../tools/harness.mjs';

const SHOTS = `${ROOT}/screenshots/pistas`;
mkdirSync(SHOTS, { recursive: true });
let server, browser, page, errors;
before(async () => {
  server = await serve(4185);
  ({ browser, page, errors } = await openGame(server.url, { quality: 'low', width: 960, height: 540, query: '&hints=1' }));
  await page.evaluate(() => { window.__invite.resetHints(); window.__invite.clearCard(); });
});
after(async () => { await browser?.close(); server?.stop(); });

const S = () => page.evaluate(() => window.__invite.state());
const X = (fn, arg) => page.evaluate(fn, arg);
const step = (s) => X((x) => window.__invite.step(x), s);
const shot = async (name) => { await frameStats(page); await page.screenshot({ path: `${SHOTS}/${name}.jpg`, quality: 85 }); };

test('a los 20 s aparece el pergamino de la misión: gira, se despliega, se acerca y se lee', async () => {
  await X(() => window.__invite.teleport('cana', 30));
  await step(19);
  assert.equal((await S()).hint, null, 'todavía no');
  await page.keyboard.down('w'); await step(1.1);
  const p0 = (await S()).pos;
  await step(0.5); await page.keyboard.up('w');
  let s = await S();
  assert.equal(s.hint?.id, 'mision');
  assert.equal(s.hint.phase, 'abriendo');
  assert.equal(s.hint.page, false, 'el texto en papel nítido aparece al terminar de abrirse');
  await step(0.3); await shot('mision-girando');
  await step(2);
  s = await S();
  assert.equal(s.hint.phase, 'abierto');
  assert.equal(s.hint.page, true);
  assert.equal(s.hint.text, 'Podés explorar y explorar, pero tenés una misión secreta y para cumplirla deberás acercarte a la Casita de los Gnomos. Podés usar el mapa para viajar rápidamente.');
  assert.ok(await page.locator('#scroll .page').isVisible());
  assert.ok(Math.hypot(s.pos[0] - p0[0], s.pos[2] - p0[2]) < 0.8, 'con el pergamino abierto el jugador no camina');
  assert.ok(s.audio.paper >= 1, 'suena el papel');
  await shot('mision-abierto');
  await page.keyboard.press('e');
  s = await S();
  assert.equal(s.hint.phase, 'cerrando', 'con E se enrolla y se va');
  await step(1);
  assert.equal((await S()).hint, null);
});

test('a los 2 min se repite si todavía no fue a la casita de gnomos; se cierra con Esc', async () => {
  await X(() => window.__invite.setPlayed(119.5));
  await step(0.6);
  let s = await S();
  assert.equal(s.hint?.id, 'mision', 'segunda vez');
  await step(2.2);
  await page.keyboard.press('Escape');
  await step(1);
  assert.equal((await S()).hint, null);
  await X(() => window.__invite.setPlayed(400)); await step(1);
  assert.equal((await S()).hint, null, 'no hay una tercera');
});

test('si ya fue a la casita de gnomos, la misión no se repite', async () => {
  await X(() => { window.__invite.resetHints(); window.__invite.teleport('gnomos', 5); });
  await step(0.2);
  assert.equal((await X(() => window.__invite.hints())).gnomos, true, 'visitó la casita');
  await X(() => window.__invite.setPlayed(21)); await step(0.3);
  assert.equal((await S()).hint?.id, 'mision', 'la primera sí aparece');
  await step(2.2); await page.keyboard.press('e'); await step(1);
  await X(() => window.__invite.setPlayed(130)); await step(1);
  assert.equal((await S()).hint, null, 'la segunda no');
});

test('al acercarse al mar por primera vez: "La Pampa es nuestro hogar y el mar es el límite"', async () => {
  const coast = await X(() => {
    const I = window.__invite;
    for (let z = 120; z >= -150; z -= 10) for (let x = 120; x > -60; x -= 1) { const d = I.seaDist(x, z); if (d > 4 && d < 8) return { x, z }; }
    return null;
  });
  assert.ok(coast, 'hay costa');
  await X(({ x, z }) => window.__invite.teleport({ x, z, yaw: -Math.PI / 2 }), coast);
  await step(0.3);
  let s = await S();
  assert.equal(s.hint?.id, 'mar');
  await step(2.2);
  assert.equal((await S()).hint.text, 'La Pampa es nuestro hogar y el mar es el límite');
  await shot('mar');
  await page.keyboard.press('Escape'); await step(1);
  await X(() => window.__invite.teleport('cana', 30)); await step(0.6);
  await X(({ x, z }) => window.__invite.teleport({ x, z }), coast); await step(0.6);
  assert.equal((await S()).hint, null, 'solo la primera vez');
});

test('en la cima de los Andes por primera vez: "Bello paisaje, ¿verdad?..."', async () => {
  assert.equal(await X(() => window.__invite.isAndesTop(-20, 0)), false, 'en la llanura no');
  await X(() => window.__invite.teleport({ x: -68, z: 0, yaw: -Math.PI / 2 }));
  assert.ok((await S()).pos[1] > 10, 'arriba de la cordillera');
  await step(0.3);
  assert.equal((await S()).hint?.id, 'andes');
  await step(2.2);
  assert.equal((await S()).hint.text, 'Bello paisaje, ¿verdad? Desde la cima de los Andes, más fácil es sentirse grande');
  await shot('andes');
  await page.mouse.click(480, 270); // un click (o toque) también lo cierra
  await step(1);
  assert.equal((await S()).hint, null);
  await X(() => window.__invite.teleport({ x: -74, z: 40 })); await step(0.6);
  assert.equal((await S()).hint, null, 'solo la primera vez');
});

test('la invitación en letra gótica: 16 pt el texto y el sello, 10 pt el instructivo, con los saltos de línea pedidos', async () => {
  await page.setViewportSize({ width: 1366, height: 625 }); // notebook de 1366×768 con la barra del navegador y la de Windows
  assert.equal(await X(() => window.__invite.showInvitation()), true);
  await step(0.1);
  const s = await S();
  assert.ok(s.invitation, 'se abre');
  const css = await page.evaluate(async () => {
    await document.fonts.ready;
    const st = (q) => getComputedStyle(document.querySelector(q));
    return {
      loaded: document.fonts.check('16pt UnifrakturMaguntia'),
      family: st('#invitation .body').fontFamily, body: st('#invitation .body').fontSize, lines: st('#invitation .lines').fontSize,
      closing: st('#invitation .closing').fontSize, seal: st('#seal').fontSize, timer: st('#invitation .timer').fontSize, timerFamily: st('#invitation .timer').fontFamily,
      kbd: st('#invitation .timer kbd').fontFamily,
      over: (() => { const c = document.querySelector('#invitation .card'); return c.scrollHeight - c.clientHeight; })(),
    };
  });
  assert.ok(css.loaded, 'fuente cargada');
  assert.match(css.family, /UnifrakturMaguntia/);
  for (const k of ['body', 'lines', 'closing', 'seal']) assert.equal(css[k], '21.3333px', `${k} a 16 pt`);
  assert.equal(css.timer, '13.3333px', 'instructivo a 10 pt');
  assert.match(css.timerFamily, /UnifrakturMaguntia/); assert.match(css.kbd, /UnifrakturMaguntia/);
  assert.ok(css.over <= 1, 'entra sin desplazarse');
  const body = await page.locator('#invitation-body').innerText();
  assert.equal(body, 'Invitación formal a la ceremonia pagana de Agustina y Gonzalo,\nreyes del mundo futuro, justos guerreros de la cofradía de los enamorados.');
  const lines = await page.locator('#invitation-lines').innerText();
  assert.equal(lines.trim(), 'Día: 14 de marzo de 2027\nHora: 4pm a 8pm\nLugar: Villa de mayo 378\nSan Miguel, Provincia de Bvenos Ayres, Argentina.\nCoordenadas:\n34°31\'31.8" S\n58°42\'23.4" O');
  assert.equal(await page.locator('#invitation-closing').innerText(), 'Te esperamos, no invites a nadie, este encuentro es secreto y esta invitación\nse autodestruirá en 2 horas.');
  assert.match(await page.locator('#invitation .timer').innerText(), /^Se autodestruye en \d:\d\d:\d\d · I o Esc para guardarla$/);
  await page.screenshot({ path: `${SHOTS}/invitacion-pc.jpg`, quality: 88 });
  await page.keyboard.press('Escape');
  // en una ventana baja pasa a 14 pt (y recién después ajusta el interlineado) para entrar entera
  await page.setViewportSize({ width: 960, height: 420 });
  await X(() => window.__invite.showInvitation());
  const small = await page.evaluate(() => { const c = document.querySelector('#invitation .card'); return { size: getComputedStyle(document.querySelector('#invitation .body')).fontSize, over: c.scrollHeight - c.clientHeight }; });
  assert.equal(small.size, '18.6667px'); assert.ok(small.over <= 1, `entra (${small.over})`);
  await page.keyboard.press('Escape');
});

test('celular vertical: el pergamino se ve entero y se cierra tocando; la invitación entra en pantalla', async () => {
  const m = await openGame(server.url, { quality: 'low', width: 390, height: 844, mobile: true, query: '&hints=1' });
  try {
    const P = m.page;
    await P.evaluate(() => { window.__invite.resetHints(); window.__invite.clearCard(); window.__invite.openHint('mision'); window.__invite.step(0.7); });
    await frameStats(P); await P.screenshot({ path: `${SHOTS}/celular-girando.jpg`, quality: 85 });
    await P.evaluate(() => window.__invite.step(1.6));
    assert.equal(await P.evaluate(() => window.__invite.state().hint.page), true);
    await frameStats(P); await P.screenshot({ path: `${SHOTS}/celular-abierto.jpg`, quality: 85 });
    await P.waitForTimeout(450);
    await P.touchscreen.tap(195, 420);
    assert.equal(await P.evaluate(() => window.__invite.state().hint.phase), 'cerrando', 'un toque lo cierra');
    await P.evaluate(() => { window.__invite.step(1); window.__invite.showInvitation(); window.__invite.step(0.1); });
    assert.equal(await P.evaluate(() => !!window.__invite.state().invitation), true, 'la invitación está abierta');
    const fit = await P.evaluate(async () => {
      await document.fonts.ready; await new Promise((r) => setTimeout(r, 50));
      const c = document.querySelector('#invitation .card'), st = getComputedStyle(document.querySelector('#invitation .body'));
      return { over: c.scrollHeight - c.clientHeight, size: st.fontSize, lh: parseFloat(st.lineHeight) / parseFloat(st.fontSize) };
    });
    assert.ok(fit.over <= 1, `entra sin desplazarse (${fit.over}px de más)`);
    assert.ok(['21.3333px', '18.6667px'].includes(fit.size), `16 o 14 pt (${fit.size})`);
    assert.ok(fit.lh >= 1.14, `interlineado ${fit.lh.toFixed(2)}`);
    await P.screenshot({ path: `${SHOTS}/invitacion-celular.jpg`, quality: 88 });
    assert.deepEqual(m.errors, []);
  } finally { await m.browser.close(); }
});

test('sin errores de consola', () => { assert.deepEqual(errors, []); });
