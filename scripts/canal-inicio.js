var liveStartupPending = true;
var homeIdleSince = null;
var homeLastFrameAt = 0;
var homeFullscreenUsed = false;

function resetHomeIdle() {
  homeIdleSince = null;
}

function listenForHomeActivity() {
  ["keydown", "mousemove", "mousedown", "touchstart", "wheel", "click",
    "visibilitychange", "webkitvisibilitychange"].forEach(function (event) {
    document.addEventListener(event, resetHomeIdle, true);
  });
}

// Only advancing preview frames can open the live player. Back remains usable
// for browsing after either an automatic or a manual fullscreen transition.
function observeHomePreview() {
  if (homeFullscreenUsed) return;
  if (liveStartupPending || Z.screen !== "home" || Z.tab !== 0 ||
      document.hidden || document.webkitHidden || Z.channelsOpen ||
      Z.categoryPickerOpen || st || ct || dt || La || Dt.isOpen() ||
      !ha || ha.paused || ha.ended || ha.error || ha.readyState < 2) {
    resetHomeIdle();
    return;
  }
  var now = Date.now();
  if (homeIdleSince === null || now - homeLastFrameAt > 3000) homeIdleSince = now;
  homeLastFrameAt = now;
  if (now - homeIdleSince < 15000) return;
  var button = document.querySelector("#screen-home .live-fullscreen");
  if (button && button._activate) {
    homeFullscreenUsed = true;
    button._activate();
  }
}

function isStartupFavorite(channel) {
  if (!channel) return false;
  return !!Z.liveFavorites[le(channel)];
}

function rememberLastLive(channel) {
  if (!isStartupFavorite(channel)) return;
  var code = le(channel);
  if (!code || (ae.lastLiveChannel && ae.lastLiveChannel.code === code)) return;
  ae.lastLiveChannel = { code: code, name: String(channel.name || "") };
  re(ee, ae);
}

function restoreStartupLive(lastPage) {
  if (!liveStartupPending) return false;

  var saved = ae.lastLiveChannel;
  var savedName = saved && String(saved.name || "").toUpperCase();
  var match = -1;
  var hbo = -1;
  var first = -1;
  var favorite = -1;
  var byName = -1;
  for (var index = 0; index < $.length; index++) {
    var channel = $[index];
    if (!channel || (!Z.adultEnabled && se(channel))) continue;
    if (first < 0) first = index;
    var starred = isStartupFavorite(channel);
    if (starred && favorite < 0) favorite = index;
    if (starred && saved && saved.code && le(channel) === saved.code) {
      match = index;
      break;
    }
    var name = String(channel.name || "").toUpperCase().replace(/^\s+|\s+$/g, "");
    if (starred && savedName && name === savedName && byName < 0) byName = index;
    if (/^HBO\s+FAMILY(?:\s+(?:HD|FHD|SD|UHD))?$/.test(name)) {
      if (hbo < 0 || (!isStartupFavorite($[hbo]) && starred)) hbo = index;
    }
  }
  if (match < 0 && !saved && hbo >= 0 && isStartupFavorite($[hbo])) match = hbo;
  if (match < 0 && !lastPage) return false;
  if (match < 0) match = byName >= 0 ? byName : hbo;
  if (match < 0) match = favorite >= 0 ? favorite : first;

  liveStartupPending = false;
  if (match >= 0) Z.channel = match;
  return true;
}

function updateStartupLiveLabel() {
  if (!fe) return;
  if (liveStartupPending && $.length) {
    fe.textContent = "Buscando canal de inicio…";
  } else if ($[Z.channel]) {
    fe.textContent = $[Z.channel].name;
  }
}
