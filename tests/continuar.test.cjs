const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");
const movie = { id: "m", title: "Película", position: 1224, duration: 6000 };
const series = { id: "s", title: "Serie", series: true, episodeId: "e7", episodeNumber: 7,
  seasonId: "s2", position: 425, duration: 1700 };

function app(history) {
  const plays = [];
  const elements = [];
  function element() {
    return { style: {}, appendChild(child) { child.parentNode = this; elements.push(child); },
      removeChild(child) { child.parentNode = null; }, setAttribute() {} };
  }
  const home = element();
  const ctx = { ae: { history }, Z: { screen: "home", tab: 0, liveFavorites: {} },
    Dt: {isOpen: () => false}, st: null, dt: null, ct: null, La: false,
    document: {getElementById: () => home, createElement: element}, u: [], L: x => x,
    se: () => false, Tr: x => "00:07:05", Aa() {},
    Kl(mode, item, episode) { plays.push([mode, item, episode, ctx.Z.resumePosition]); } };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(require.resolve("../scripts/continuar-viendo.js"), "utf8"), ctx);
  ctx.offerStartupResume();
  return { ctx, elements, plays, press(code) { return ctx.handleStartupResumeKey({keyCode: code, preventDefault() {}}); } };
}

test("OK reanuda la película más reciente a su segundo; omite terminadas y entradas sin avance", () => {
  const tv = app([{ ...series, position: 1695 }, { ...movie, position: 0 }, movie, series]);
  assert.equal(tv.plays.length, 0);
  assert.equal(tv.press(13), true);
  assert.deepEqual(tv.plays.map(([mode, item, episode, pos]) => [mode, item.id, episode, pos]),
    [["vod", "m", null, 1224]]);
});

test("OK usa el capítulo y la temporada guardados, incluso con catálogo aún vacío", () => {
  const tv = app([series, movie]);
  tv.press(13);
  assert.equal(tv.plays[0][1].seasonId, "s2");
  assert.equal(tv.plays[0][2].id, "e7");
  assert.equal(tv.plays[0][3], 425);
});

test("Navegar descarta la oferta; al volver al menú no reaparece", () => {
  const tv = app([movie]);
  assert.equal(tv.press(40), false);
  tv.ctx.offerStartupResume();
  assert.equal(tv.press(13), false);
  assert.equal(tv.plays.length, 0);
});

test("Sin historial pendiente, OK conserva su función habitual", () => {
  const tv = app([{...series, episodeId: ""}, {...movie, position: 5998}]);
  assert.equal(tv.elements.length, 0);
  assert.equal(tv.press(13), false);
});

test("Una película suspendida vuelve a la entrada una sola vez al reabrir", () => {
  const {ctx} = app([movie]);
  let stopped = 0, reopened = 0;
  Object.assign(ctx.Z, {screen: "player", playerMode: "vod", playerItem: movie});
  Object.assign(ctx, {Pe: {readyState: 4}, ql: () => 1224, Nl: () => 6000,
    Ni: (pos, dur) => { assert.equal(pos, 1224); assert.equal(dur, 6000); }, Hl: () => stopped++,
    window: {location: {reload: () => reopened++}}});
  ctx.document.hidden = true;
  ctx.onResumeVisibility();
  ctx.onResumeVisibility();
  assert.equal(stopped, 1);
  ctx.document.hidden = false;
  ctx.onResumeVisibility();
  ctx.onResumeVisibility();
  assert.equal(reopened, 1);
});
