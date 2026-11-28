const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const { Readable } = require("node:stream");

const [manifestFile, originalFile, expectedFactory, editionFile] = process.argv.slice(2);
const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
const original = fs.readFileSync(originalFile);
const expected = fs.readFileSync(expectedFactory);
const edition = require(path.resolve(editionFile));
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xuper-ota-test-"));
const config = {
  repo: manifest.repo,
  recipeId: manifest.recipe_sha256,
  tempDir: directory,
  helper: fs.readFileSync(path.join(__dirname, "../scripts/canal-inicio.js"), "utf8")
    .replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"),
  hooks: require("../scripts/hooks.json"),
};

const own = "https://github.com/" + config.repo + "/releases/latest/download/actualizacion.json";
const upstream = /^https:\/\/github\.com\/cristianco7\/XUPER-HYDRA-PORT-WEBOS\/releases\/download\//;
let current = "3.1.85";
let corrupt = false;
let installations = 0;
let lastResult;

https.get = function (address, callback) {
  assert.ok(address === own || upstream.test(address), address);
  const request = new EventEmitter();
  request.setTimeout = () => {};
  request.abort = () => {};
  process.nextTick(() => {
    const payload = address === own ? Buffer.from(JSON.stringify(manifest)) :
      corrupt ? Buffer.concat([original, Buffer.from("cambio")]) : original;
    const response = Readable.from([payload]);
    response.statusCode = 200;
    callback(response);
  });
  return request;
};

const updater = edition.makeUpdater(config, (file, _progress, done, target) => {
  assert.equal(target, manifest.upstream_version);
  assert.deepEqual(fs.readFileSync(file), expected);
  installations += 1;
  lastResult = file;
  current = target;
  done(null);
}, () => current, () => {});
const check = () => new Promise((resolve, reject) =>
  updater.checkUpdate(current, (err, offer) => err ? reject(err) : resolve(offer)));
const apply = (address, version) => new Promise((resolve, reject) =>
  updater.applyUpdate(address, () => {}, (err, result) => err ? reject(err) : resolve(result), version));

async function main() {
  try {
    const first = await check();
    assert.equal(first.updateAvailable, true);
    assert.equal(first.ipkUrl, own);
    await assert.rejects(() => apply("https://example.com/otro.ipk", first.latestVersion));
    corrupt = true;
    await assert.rejects(() => apply(first.ipkUrl, first.latestVersion), /SHA-256/);
    assert.equal(installations, 0);
    corrupt = false;
    assert.equal((await apply(first.ipkUrl, first.latestVersion)).success, true);
    assert.equal(installations, 1);
    assert.equal((await check()).updateAvailable, false);
    for (let i = 0; i < 10 && fs.existsSync(lastResult); i++) {
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.equal(fs.existsSync(lastResult), false);
    console.log("OTA simulada con IPK real verificada. Lectura del manifiesto, versión superior, archivo alterado rechazado y paquete idéntico.");
  } finally {
    if (fs.readdirSync(directory).length === 0) fs.rmdirSync(directory);
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
