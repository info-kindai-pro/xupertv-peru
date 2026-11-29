var resumeOffered = false;
var resumeCard = null;
var resumeEntry = null;

function canResumeEntry(entry) {
    if (!entry || !entry.id || !entry.title || (entry.series && !entry.episodeId)) return false;
    var position = Number(entry.position);
    var duration = Number(entry.duration);
    if (!isFinite(position) || position < 5) return false;
    if (duration > 0 && position >= duration - Math.min(25, duration * 0.05)) return false;
    return Z.adultEnabled || !se({name: entry.title, category: entry.category});
}
function lastUnfinished() {
  var history = ae.history || [];
  for (var i = 0; i < history.length; i++) {
    if (canResumeEntry(history[i])) return history[i];
  }
  return null;
}

function dismissStartupResume() {
  if (resumeCard && resumeCard.parentNode) resumeCard.parentNode.removeChild(resumeCard);
  resumeCard = null;
  resumeEntry = null;
}

function acceptStartupResume() {
  var entry = resumeEntry;
  dismissStartupResume();
  if (!entry) return;
  playSavedEntry(entry);
}

function playSavedEntry(entry) {
  var item;
  for (var i = 0; i < u.length; i++) {
    if (String(u[i].id) === String(entry.id)) {
      // The catalog is shared. Season selection belongs to this playback.
      item = {};
      for (var field in u[i]) if (Object.prototype.hasOwnProperty.call(u[i], field)) item[field] = u[i][field];
      break;
    }
  }
  if (!item) {
    item = L({id: entry.id, title: entry.title, poster: entry.poster,
      type: entry.series ? "teleplay" : "movie", portal: true}, 0);
    item._portal = true;
  }
  var episode = null;
  Z.detailSeason = 0;
  if (entry.series) {
    item.type = "teleplay";
    item.kind = "serie";
    item.seasonId = entry.seasonId || item.seasonId || entry.id;
    var seasons = item.seasons || [];
    for (var j = 0; j < seasons.length; j++) {
      if (String(seasons[j].id) === String(item.seasonId)) Z.detailSeason = j;
    }
    episode = {id: entry.episodeId, number: entry.episodeNumber};
    var episodes = item.episodes || [];
    for (var k = 0; k < episodes.length; k++) {
      if (String(episodes[k].id) === String(entry.episodeId)) episode = episodes[k];
    }
  }
  Aa();
  Z.detailEpisode = episode;
  Z.resumePosition = Math.floor(Number(entry.position));
  Kl("vod", item, episode);
}

function handleStartupResumeKey(event) {
  if (!resumeCard) return false;
  if (Z.screen !== "home" || Z.tab !== 0 || Dt.isOpen() || Z.channelsOpen ||
      Z.categoryPickerOpen || st || ct || dt || La) {
    dismissStartupResume();
    return false;
  }
  var code = event.keyCode || event.which;
  if (code === 13 || event.key === "Enter") {
    event.preventDefault();
    acceptStartupResume();
    return true;
  }
  if (code === 461 || code === 27 || code === 8 || event.key === "Back" || event.key === "Escape") {
    Pt = Date.now();
    At = Pt + 250;
    event.preventDefault();
    dismissStartupResume();
    return true;
  }
  if (code >= 37 && code <= 40) dismissStartupResume();
  return false;
}

function offerStartupResume() {
  if (resumeOffered || Z.screen !== "home" || Z.tab !== 0) return;
  resumeOffered = true;
  resumeEntry = lastUnfinished();
  if (!resumeEntry) return;
  var card = document.createElement("section");
  resumeCard = card;
  card.id = "startup-resume";
  card.setAttribute("aria-label", "Continuar viendo");
  card.style.cssText = "position:absolute;right:48px;bottom:48px;z-index:50;width:512px;padding:24px 30px;border-radius:16px;background:#fff;color:#172033;box-shadow:0 8px 32px rgba(0,0,0,.34);text-align:left;box-sizing:border-box";
  function line(tag, value, css) {
    var el = document.createElement(tag);
    el.textContent = value;
    el.style.cssText = css;
    card.appendChild(el);
    return el;
  }
  var entry = resumeEntry;
  line("div", "¿Continuar viendo?", "font-size:24px;color:#525d6c");
  line("div", entry.title, "font-size:33px;font-weight:bold;line-height:1.15;max-height:76px;overflow:hidden;margin:6px 0");
  var chapter = entry.series && entry.episodeNumber ? "Episodio " + entry.episodeNumber + " · " : "";
  line("div", chapter + "Desde " + Tr(entry.position), "font-size:24px;margin-bottom:14px");
  var play = line("button", "OK · Continuar", "font:inherit;font-size:24px;font-weight:bold;background:#7f1630;color:#fff;padding:8px 16px;border:0;border-radius:8px");
  var skip = line("button", "Ahora no", "font:inherit;font-size:24px;background:#edf0f3;color:#273243;padding:8px 16px;margin-left:12px;border:0;border-radius:8px");
  play.onclick = function (e) { e.stopPropagation(); acceptStartupResume(); };
  skip.onclick = function (e) { e.stopPropagation(); dismissStartupResume(); };
  document.getElementById("screen-home").appendChild(card);
}

function saveLeavingVod() {
  if (Z.playerMode === "vod" && (Z.screen === "player" || Z.screen === "detail") &&
      Pe && Pe.readyState >= 2 && !Pe.error && !Pe.seeking) Ni(ql(), Nl(), true);
}

var reopenWithHistory = false;
function onResumeVisibility() {
  if (document.hidden || document.webkitHidden) {
    if (!reopenWithHistory && Z.playerMode === "vod" && Z.playerItem &&
        (Z.screen === "player" || Z.screen === "detail") && Pe && Pe.readyState >= 2) {
      reopenWithHistory = true;
      // The native stop records the playhead and releases the decoder.
      var position = ql();
      var duration = Nl();
      Hl();
      Ni(position, duration, true);
    }
  } else if (reopenWithHistory) {
    reopenWithHistory = false;
    window.location.reload();
  }
}

function listenForResumeActivity() {
  document.addEventListener("click", function (event) {
    if (resumeCard && !resumeCard.contains(event.target)) dismissStartupResume();
  }, true);
  document.addEventListener("visibilitychange", onResumeVisibility, false);
  document.addEventListener("webkitvisibilitychange", onResumeVisibility, false);
  document.addEventListener("webOSRelaunch", onResumeVisibility, false);
  window.addEventListener("pagehide", saveLeavingVod, false);
}
