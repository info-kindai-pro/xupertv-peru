"use strict";

var fs = require("fs");
var https = require("https");
var url = require("url");
var zlib = require("zlib");
var crypto = require("crypto");
var appId = "com.webosflux.xuptertv.fidelity";
var app = "usr/palm/applications/" + appId;
var service = "usr/palm/services/" + appId + ".service";
var engineName = "peru-edition.js";
var upstream = "cristianco7/XUPER-HYDRA-PORT-WEBOS";
var maxIpk = 48 * 1024 * 1024;
var maxTar = 80 * 1024 * 1024;

function bytes(value, encoding) {
  return Buffer.from ? Buffer.from(value, encoding) : new Buffer(value, encoding);
}

function zeroes(size) {
  if (Buffer.alloc) return Buffer.alloc(size);
  var buffer = new Buffer(size);
  buffer.fill(0);
  return buffer;
}

function digest(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function validVersion(value) {
  return typeof value === "string" && /^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/.test(value);
}

function validDigest(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function validRepo(repo) {
  return typeof repo === "string" && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9][A-Za-z0-9._-]{0,98}$/.test(repo);
}

function compare(a, b) {
  var x = a.split(".");
  var y = b.split(".");
  for (var i = 0; i < 3; i++) {
    var difference = Number(x[i]) - Number(y[i]);
    if (difference) return difference;
  }
  return 0;
}

function upstreamUrl(version) {
  return "https://github.com/" + upstream + "/releases/download/v" +
    version + "/" + appId + "_" + version + "_all.ipk";
}

function once(fn) {
  var called = false;
  return function () {
    if (called) return;
    called = true;
    return fn.apply(null, arguments);
  };
}

function collect(stream, limit, cb) {
  var finish = once(cb);
  var parts = [];
  var size = 0;
  var exceeded = false;
  stream.on("data", function (part) {
    size += part.length;
    if (size > limit) {
      exceeded = true;
      finish(new Error("El archivo supera el tamaño permitido"));
      if (stream.destroy) stream.destroy();
      return;
    }
    if (!exceeded) parts.push(part);
  });
  stream.on("error", finish);
  stream.on("aborted", function () { finish(new Error("Descarga interrumpida")); });
  stream.on("end", function () { if (!exceeded) finish(null, Buffer.concat(parts, size)); });
}

function download(address, limit, cb, redirects) {
  var finish = once(cb);
  var parsed = url.parse(address);
  if (redirects > 5 || parsed.protocol !== "https:" || parsed.auth ||
      (parsed.port && parsed.port !== "443") ||
      !/^(github\.com|release-assets\.githubusercontent\.com|objects\.githubusercontent\.com)$/.test(parsed.hostname || "")) {
    return finish(new Error("Origen de descarga inválido"));
  }
  var request = https.get(address, function (res) {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      return download(url.resolve(address, res.headers.location), limit, finish, redirects + 1);
    }
    if (res.statusCode !== 200) {
      res.resume();
      return finish(new Error("GitHub respondió HTTP " + res.statusCode));
    }
    collect(res, limit, finish);
  });
  request.on("error", finish);
  request.setTimeout(20000, function () {
    finish(new Error("Tiempo de espera de GitHub agotado"));
    request.abort();
  });
}

function replaceOnce(text, marker, replacement) {
  var left = text.indexOf(marker);
  if (left < 0 || text.indexOf(marker, left + marker.length) >= 0) {
    throw new Error("Cambió un punto de integración del upstream: " + marker.slice(0, 55));
  }
  return text.slice(0, left) + replacement + text.slice(left + marker.length);
}

function patchFrontend(source, recipe) {
  var text = source.toString("utf8");
  for (var i = 0; i < recipe.hooks.length; i++) {
    var hook = recipe.hooks[i];
    text = replaceOnce(text, hook[0], (i === 0 ? recipe.helper : "") + hook[1]);
  }
  var start = "function Ja(e,t){Qa(";
  var end = "function Ya(t,a){";
  var left = text.indexOf(start);
  var right = text.indexOf(end);
  if (left < 0 || right <= left || text.indexOf(start, left + start.length) >= 0 ||
      text.indexOf(end, right + end.length) >= 0) {
    throw new Error("Cambió el punto de integración de actualizaciones");
  }
  return bytes(text.slice(0, left) +
    'function Ja(e,t){return t(new Error("No se pudo consultar XuperTV LG OS"));}' +
    text.slice(right), "utf8");
}

function arParts(input) {
  if (input.length > maxIpk || input.toString("ascii", 0, 8) !== "!<arch>\n") {
    throw new Error("Paquete ar/IPK inválido");
  }
  var parts = [];
  var offset = 8;
  while (offset < input.length) {
    var header = input.slice(offset, offset + 60);
    var field = header.toString("ascii", 48, 58).trim();
    if (header.length !== 60 || header[58] !== 96 || header[59] !== 10 || !/^\d+$/.test(field)) {
      throw new Error("Cabecera ar inválida");
    }
    var size = Number(field);
    var end = offset + 60 + size;
    if (end + size % 2 > input.length) throw new Error("Paquete ar truncado");
    parts.push({header: header, name: header.toString("ascii", 0, 16).trim().replace(/\/$/, ""),
      data: input.slice(offset + 60, end)});
    offset = end + size % 2;
  }
  if (parts.map(function (p) {return p.name;}).join(",") !== "debian-binary,control.tar.gz,data.tar.gz") {
    throw new Error("Estructura IPK inesperada");
  }
  return parts;
}

function arJoin(parts) {
  var chunks = [bytes("!<arch>\n")];
  parts.forEach(function (part) {
    var n = String(part.data.length);
    chunks.push(part.header.slice(0, 48), bytes((n + "          ").slice(0, 10)), part.header.slice(58), part.data);
    if (part.data.length % 2) chunks.push(bytes("\n"));
  });
  return Buffer.concat(chunks);
}

function field(header, offset, length) {
  return header.toString("utf8", offset, offset + length).split("\0", 1)[0];
}

function octal(value, width) {
  var v = value.toString(8);
  return bytes(("000000000000" + v).slice(-(width - 1)) + "\0");
}

function tarFile(originalHeader, data, name) {
  var header = bytes(originalHeader);
  if (name) {
    if (bytes(name).length > 100) throw new Error("Nombre de miembro demasiado largo");
    header.fill(0, 0, 100);
    bytes(name).copy(header);
  }
  octal(data.length, 12).copy(header, 124);
  header.fill(32, 148, 156);
  var sum = 0;
  for (var i = 0; i < header.length; i++) sum += header[i];
  octal(sum, 7).copy(header, 148);
  return [header, data, zeroes((512 - data.length % 512) % 512)];
}

function patchTar(tar, recipe, version, edition) {
  var files = {};
  var pieces = [];
  var offset = 0;
  var longName = "";
  var updatedService = false;
  var verifiedIdentity = false;
  while (offset + 512 <= tar.length) {
    var header = tar.slice(offset, offset + 512);
    if (!header[0]) break;
    var sizeText = field(header, 124, 12).trim();
    if (!/^[0-7]+$/.test(sizeText)) throw new Error("Tar usa un tamaño no compatible");
    var size = parseInt(sizeText, 8);
    var paddedEnd = offset + 512 + Math.ceil(size / 512) * 512;
    if (paddedEnd > tar.length) throw new Error("Tar truncado");
    var body = tar.slice(offset + 512, offset + 512 + size);
    var prefix = field(header, 345, 155);
    var name = longName || ((prefix ? prefix + "/" : "") + field(header, 0, 100));
    name = name.replace(/^\.\//, "");
    var type = String.fromCharCode(header[156]);
    longName = type === "L" ? field(body, 0, body.length) : "";
    var patched = null;
    if (name === app + "/appinfo.json") {
      var meta = JSON.parse(body.toString("utf8"));
      if (meta.id !== appId || meta.version !== version || verifiedIdentity) throw new Error("App o versión inesperada");
      verifiedIdentity = true;
      meta.title = "XuperTV LG OS";
      patched = bytes(JSON.stringify(meta, null, 2) + "\n", "utf8");
      files.appinfo_sha256 = digest(patched);
    }
    if (name === service + "/services.json") {
      var methods = JSON.parse(body.toString("utf8"));
      var services = methods.services || [];
      if (services.length !== 1 || services[0].name !== appId + ".service" ||
          !Array.isArray(services[0].commands) || services[0].commands.some(function(c){return c.name === "familyRating";})) {
        throw new Error("Declaración del servicio incompatible");
      }
      services[0].commands.push({name:"familyRating",public:false});
      patched = bytes(JSON.stringify(methods, null, 2) + "\n", "utf8");
      files.services_json_sha256 = digest(patched);
    } else if (name === app + "/index.html") {
      patched = bytes(replaceOnce(body.toString("utf8").replace(/Xuper Port webOS/g, "XuperTV LG OS"), "Port LG webOS <span>CRISTIANCODEV</span>",
        "XuperTV <span>LG OS</span>"), "utf8");
      if (files.index_html_sha256) throw new Error("Miembro duplicado");
      files.index_html_sha256 = digest(patched);
    } else if (name === app + "/js/app.js") {
      patched = patchFrontend(body, recipe);
      if (files.app_js_sha256) throw new Error("Miembro duplicado");
      files.app_js_sha256 = digest(patched);
    } else if (name === service + "/updater.js") {
      if (updatedService || prefix) throw new Error("Miembro de actualización incompatible");
      var updater = body.toString("utf8");
      if (updater.indexOf("module.exports={init:setLunaService,checkUpdate:checkUpdate,applyUpdate:applyUpdate,compareSemVer:compareSemVer}") < 0 ||
          updater.indexOf("installViaLunaSend=function") < 0 || updater.indexOf("installedAppVersion") < 0 ||
          updater.indexOf("relaunchApp") < 0) throw new Error("Cambió el instalador oficial");
      var bridge = '\nrequire("./peru-edition").attach(module.exports,installViaLunaSend,installedAppVersion,relaunchApp);\n';
      patched = Buffer.concat([body, bytes(bridge)]);
      pieces = pieces.concat(tarFile(header, edition, service + "/" + engineName));
      files.updater_sha256 = digest(patched);
      files.edition_sha256 = digest(edition);
      updatedService = true;
    } else if (name === service + "/" + engineName || type === "x" || type === "g") {
      throw new Error("Formato de archivo del servicio no compatible");
    }
    pieces = pieces.concat(patched ? tarFile(header, patched) : [tar.slice(offset, paddedEnd)]);
    offset = paddedEnd;
  }
  if (!verifiedIdentity || !updatedService || !files.services_json_sha256 || !files.app_js_sha256 || !files.index_html_sha256) {
    throw new Error("Faltan archivos requeridos");
  }
  pieces.push(zeroes(1024));
  return {tar: Buffer.concat(pieces), files: files};
}

function build(input, recipe, version, expected, edition, cb) {
  var parts;
  try {
    if (!validVersion(version) || !validDigest(expected) || digest(input) !== expected) {
      throw new Error("El SHA-256 del IPK original no coincide");
    }
    parts = arParts(input);
  } catch (err) { return cb(err); }
  var gunzip = zlib.createGunzip();
  collect(gunzip, maxTar, function (err, tar) {
    if (err) return cb(err);
    var result;
    try { result = patchTar(tar, recipe, version, edition); }
    catch (failure) { return cb(failure); }
    zlib.gzip(result.tar, function (gzipErr, compressed) {
      if (gzipErr) return cb(gzipErr);
      parts[2].data = compressed;
      cb(null, arJoin(parts), result.files);
    });
  });
  gunzip.end(parts[2].data);
}

function getManifest(repo, recipeId, cb) {
  var manifestUrl = "https://github.com/" + repo + "/releases/latest/download/actualizacion.json";
  download(manifestUrl, 16384, function (err, raw) {
    if (err) return cb(err);
    var m;
    try {
      m = JSON.parse(raw.toString("utf8"));
      if (m.schema !== 2 || m.repo !== repo || !validVersion(m.upstream_version) ||
          !validDigest(m.recipe_sha256) || !validDigest(m.upstream_sha256) ||
          !validDigest(m.services_json_sha256) || !validDigest(m.appinfo_sha256) || !validDigest(m.app_js_sha256) || !validDigest(m.index_html_sha256) ||
          !validDigest(m.updater_sha256) || !validDigest(m.edition_sha256)) {
        throw new Error("Receta de actualización inválida");
      }
      if (m.recipe_sha256 !== recipeId) throw new Error("Cambió el motor del parche. Reinstala desde el PC.");
    } catch (failure) { return cb(failure); }
    cb(null, m, manifestUrl);
  }, 0);
}

function makeUpdater(config, install, installedVersion, relaunch) {
  var active = false;
  var offered;
  return {
    checkUpdate: function (current, cb) {
      if (!config.repo) return cb(null, {updateAvailable: false});
      getManifest(config.repo, config.recipeId, function (err, m, manifestUrl) {
        if (err) return cb(err);
        var currentVersion = installedVersion() || current;
        var available = validVersion(currentVersion) && compare(m.upstream_version, currentVersion) > 0;
        offered = available ? {manifest: m, address: manifestUrl} : null;
        cb(null, {
          updateAvailable: available,
          latestVersion: m.upstream_version,
          currentVersion: currentVersion,
          ipkUrl: available ? manifestUrl : "",
          changelog: "XuperTV LG OS · Continuar viendo",
          releaseDate: ""
        });
      });
    },
    applyUpdate: function (address, progress, done, version) {
      if (active) return done(new Error("Ya se está instalando una actualización"));
      if (!offered || address !== offered.address || version !== offered.manifest.upstream_version) {
        return done(new Error("Primero comprueba actualizaciones en la app"));
      }
      var m = offered.manifest;
      var running = installedVersion();
      if (!validVersion(running) || compare(version, running) <= 0) {
        return done(new Error("La actualización no es posterior a la instalada"));
      }
      active = true;
      var savePath;
      var finish = once(function (err) {
        active = false;
        if (savePath) fs.unlink(savePath, function () {});
        if (err) return done(err);
        offered = null;
        progress("success", 100, "Actualización instalada");
        done(null, {success:true});
        setTimeout(relaunch, 1000);
      });
      progress("downloading", 0, "Descargando el paquete original");
      download(upstreamUrl(version), maxIpk, function (err, original) {
        if (err) return finish(err);
        progress("downloading", 80, "Preparando XuperTV LG OS");
        fs.readFile(__filename, function (readErr, edition) {
          if (readErr) return finish(readErr);
          build(original, config, version, m.upstream_sha256, edition, function (buildErr, packageData, files) {
            if (buildErr) return finish(buildErr);
            for (var key in files) {
              if (files[key] !== m[key]) return finish(new Error("El paquete no coincide con lo validado por Actions"));
            }
            var target = (config.tempDir || "/tmp") + "/xuper-peru-" + crypto.randomBytes(12).toString("hex") + ".ipk";
            fs.writeFile(target, packageData, {flag:"wx",mode:384}, function (writeErr) {
              if (writeErr) return finish(writeErr);
              savePath = target;
              progress("installing", 100, "Instalando XuperTV LG OS");
              install(savePath, function () {}, finish, version);
            });
          });
        });
      }, 0);
    }
  };
}

function attach(updater, install, installedVersion, relaunch) {
  var init = updater.init;
  updater.init = function (service) {
    init(service);
    // The app registers its loopback transport after updater.init returns.
    process.nextTick(function () {
      service.register("familyRating", function (message) {
        module.exports.familyLookup(message.payload || {}, function (err, result) {
          if (err) return message.respond({returnValue:false, errorText:err.message});
          result.returnValue = true;
          message.respond(result);
        });
      });
    });
  };
  var scoped = makeUpdater(editionConfig, install, installedVersion, relaunch);
  updater.checkUpdate = scoped.checkUpdate;
  updater.applyUpdate = scoped.applyUpdate;
}

function loadHelper() {
  var path = require("path");
  return ["canal-inicio.js", "continuar-viendo.js", "family-ui.js"].map(function (file) {
    return fs.readFileSync(path.join(__dirname, file), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  }).join("\n");
}

function cli() {
  var path = require("path");
  var base = __dirname;
  var input = process.argv[2];
  var out = process.argv[3];
  var repo = process.argv[4];
  var version = process.argv[5];
  var expected = process.argv[6];
  if (repo && !validRepo(repo)) throw new Error("Usa el formato dueño/repositorio");
  var engine = fs.readFileSync(__filename, "utf8").replace(/\r\n/g, "\n");
  engine += "\n" + fs.readFileSync(path.join(base, "family-source.cjs"), "utf8").replace(/\r\n/g, "\n");
  var helper = loadHelper();
  var hooks = JSON.parse(fs.readFileSync(path.join(base, "hooks.json"), "utf8"));
  var recipeId = digest(bytes(JSON.stringify([engine, helper, hooks, repo])));
  var config = {repo:repo, recipeId:recipeId, helper:helper, hooks:hooks};
  var edition = bytes(engine + "\nvar editionConfig = " + JSON.stringify(config) + ";\n");
  build(fs.readFileSync(input), config, version, expected, edition, function (err, data, files) {
    if (err) { console.error(err.message); process.exitCode = 1; return; }
    fs.writeFileSync(out, data);
    files.recipe_sha256 = recipeId;
    console.log(JSON.stringify(files));
  });
}

module.exports = {loadHelper:loadHelper, attach:attach, build:build, makeUpdater:makeUpdater, compare:compare};
if (require.main === module) cli();
