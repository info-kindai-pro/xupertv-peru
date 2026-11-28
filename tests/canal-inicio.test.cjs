const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");
const script = fs.readFileSync(require.resolve("../scripts/canal-inicio.js"), "utf8");
const hbo = { name: "HBO FAMILY HD", channelCode: "1" };
const news = { name: "Noticias", channelCode: "2" };
const farm = { name: "La Granja", channelCode: "3" };

function open(profile) {
  const context = {
    $: [],
    Z: { channel: 0, liveFavorites: profile.liveFavorites },
    ae: profile,
    ee: "profile",
    le: (channel) => String(channel.channelCode),
    se: (channel) => !!channel.adult,
    re: (_key, saved) => { profile = saved; },
    fe: {},
  };
  vm.createContext(context);
  vm.runInContext(script, context);
  return context;
}

test("HBO Family es el primer canal sin favorito recordado, incluso en otra página", () => {
  const app = open({ liveFavorites: {1: true} });
  app.$.push(farm);
  assert.equal(app.restoreStartupLive(false), false);
  app.$.push(hbo);
  assert.equal(app.restoreStartupLive(false), true);
  assert.equal(app.$[app.Z.channel], hbo);
});

test("Solo ver un favorito actualiza la elección y se recupera por código", () => {
  const profile = { liveFavorites: {1: true, 2: true} };
  const app = open(profile);
  app.rememberLastLive(news);
  app.rememberLastLive(farm);
  assert.equal(profile.lastLiveChannel.code, "2");
  const reopened = open(profile);
  reopened.$.push(farm, hbo, news);
  reopened.restoreStartupLive(true);
  assert.equal(reopened.$[reopened.Z.channel], news);
  delete profile.liveFavorites[2];
  const afterRemoval = open(profile);
  afterRemoval.$.push(news, hbo);
  afterRemoval.restoreStartupLive(true);
  assert.equal(afterRemoval.$[afterRemoval.Z.channel], hbo);
});

test("Si falta HBO Family, elige un favorito disponible", () => {
  const app = open({ liveFavorites: {2: true} });
  app.$.push(farm, news);
  app.restoreStartupLive(true);
  assert.equal(app.$[app.Z.channel], news);
});
