var familyCacheKey = "xuper_family_ratings_v1";
var familyCache = ne(familyCacheKey, {}) || {};
var familyWaiting = {};
var familyPanel = null;
var familyWords = {sex:"sexo", drugs:"drogas", violence:"violencia", fear:"miedo o terror"};
function familyPrefs() {
  if (!ae.familyPrefs) ae.familyPrefs = {ceiling:null, filter:"clear", liked:{}, approved:{}};
  return ae.familyPrefs;
}
function familyQuery(item, episode) {
  var series = !!_(item), season = series && item.seasons && item.seasons[Z.detailSeason||0];
  var title=String(item._seriesTitle||item.title||"").trim();
  if(series)title=title.replace(/\s+[-–]?\s*(?:temporada\s+|[TS])\d+\s*$/i,"").trim();
  var y=String(item.year||item.releaseDate||"").match(/^\d{4}/);
  return {title:title,series:series,year:y?Number(y[0]):0,
    season:episode?Number(season&&season.number)||Number(episode.seasonNumber)||0:0,
    episode:episode?Number(episode.number||episode.seriesNumber)||0:0};
}
function familyKey(q) {return JSON.stringify([q.title,q.year,q.series,q.season,q.episode]);}
function familyRead(q) {
  var r=familyCache[familyKey(q)];
  return r && Date.now()-r.time < (r.data.unavailable?180000:r.data.label?2592000000:86400000) ? r.data : null;
}
function familyLookup(q, callback) {
  var key=familyKey(q), known=familyRead(q);
  if(known)return callback(known);
  if(familyWaiting[key]){familyWaiting[key].push(callback);return;}
  familyWaiting[key]=[callback];
  U("familyRating",q,function(error,res){
    var data=(!error&&res&&res.returnValue!==false)?res:{unavailable:true};
    familyCache[key]={time:Date.now(),data:data};
    var keys=Object.keys(familyCache);
    if(keys.length>600) {
      keys.sort(function(a,b){return familyCache[a].time-familyCache[b].time;});
      delete familyCache[keys[0]];
    }
    re(familyCacheKey,familyCache);
    var pending=familyWaiting[key]; delete familyWaiting[key];
    pending.forEach(function(fn){fn(data);});
  },50000);
}
function familyLabel(info) {
  if(!info||info.unavailable)return "Edad sin verificar";
  if(!info.label)return "Edad sin dato";
  return info.label+" · "+info.country;
}
function familyBadge(host,item) {
  var badge=a("span","detail-badge","Edad · Consultando…");
  host.appendChild(badge);
  var ep=_(item) && Z.detailEpisode;
  var q=familyQuery(item,ep), seriesQuery=familyQuery(item,null);
  familyLookup(q,function(data){
    if(badge.parentNode)badge.textContent="Edad · "+familyLabel(data)+(data.scope==="Episodio"?" · episodio":"");
  });
  // Sorting the catalog uses whole-title ratings. Never copy an episode to the series.
  if(q.episode && q.season && !familyRead(seriesQuery)) familyLookup(seriesQuery,function(){});
}
function familyAllowed(item, info, prefs) {
  if(prefs.ceiling!=null && (!info||info.age==null||info.age>prefs.ceiling))return false;
  if(prefs.filter==="approved")return !!prefs.approved[String(item.id)];
  if(!info||!info.label)return false;
  if(prefs.filter==="clear")return info.complete===true && Array.isArray(info.warnings) && info.warnings.length===0;
  return true;
}
function familyOrdered(items, prefs) {
  var weights={}, viewed={};
  (ae.history||[]).forEach(function(h){if(h)viewed[String(h.id)]=true;});
  items.forEach(function(item){
    var id=String(item.id),w=prefs.liked[id]?4:Z.favs&&Z.favs[id]?2:viewed[id]?1:0;
    if(w)(item.genres||[]).forEach(function(g){if(g&&g!=="Sin clasificar")weights[g]=(weights[g]||0)+w;});
  });
  return items.map(function(item,index){
    var score=(item.genres||[]).reduce(function(sum,g){return sum+(weights[g]||0);},0);
    return {item:item,score:score,index:index};
  }).sort(function(a,b){return b.score-a.score||a.index-b.index;}).map(function(e){return e.item;});
}
function openFamilyPanel(item) {
  if(familyPanel)return;
  var oldFocus=Z.focus, prefs=familyPrefs(), overlay=document.createElement("div");
  overlay.id="family-guide"; overlay.setAttribute("role","dialog");overlay.setAttribute("aria-label","En familia");
  overlay.style.cssText="position:absolute;inset:0;top:0;left:0;width:100%;height:100%;z-index:1600;background:rgba(16,23,33,.64);display:flex;align-items:center;justify-content:center";
  var card=document.createElement("div");card.style.cssText="background:white;color:#172033;padding:32px 44px;width:920px;max-height:90%;overflow:auto;border-radius:20px;box-sizing:border-box";
  overlay.appendChild(card);(document.getElementById("app")||document.body).appendChild(overlay);
  var ref={el:overlay, fetching:false}; familyPanel=ref;
  function line(tag,text,css) {var el=document.createElement(tag);el.textContent=text;el.style.cssText=css;card.appendChild(el);return el;}
  line("h2",item?item.title:"En familia","font-size:38px;line-height:1.1;margin:0 0 14px;max-height:90px;overflow:hidden");
  var summary=line("div",item?"Consultando clasificación…":"","font-size:28px;font-weight:700;margin:0 0 8px");
  var detail=line("div","","font-size:23px;line-height:1.3;margin-bottom:18px;color:#475568");
  var buttons=[], initialScan=null;
  function button(label, action) {
    var b=line("button",label,"display:block;text-align:left;width:100%;font:inherit;font-size:23px;padding:7px 16px;margin:5px 0;background:#f1f3f6;color:#182536;border:2px solid transparent;border-radius:8px");
    b.className="focusable";b._activate=action;b.onclick=function(e){e.stopPropagation();St(b);action();};
    b._onFocus=function(){buttons.forEach(function(v){
      v.style.borderColor=v===b?"#851d38":"transparent";
      v.style.background=v===b?"#851d38":"#f1f3f6";
      v.style.setProperty("color",v===b?"white":"#182536","important");
    });};
    b._onMove=function(dir){var i=buttons.indexOf(b);if(dir==="up"||dir==="down")St(buttons[(i+(dir==="up"?-1:1)+buttons.length)%buttons.length]);return true;};
    buttons.push(b);return b;
  }
  function save(){re(ee,ae);}
  function close(){Dt.close();}
  function catalogItems() {
    return u.filter(function(x){return x&&x.id&&x.title&&(Z.adultEnabled||!se({name:x.title,category:x.category}));});
  }
  if(item){
    var id=String(item.id), q=familyQuery(item,_(item)&&Z.detailEpisode), info, guide;
    function update(){
      like.textContent=prefs.liked[id]?"Me gusta ✓":"Me gusta";
      approve.textContent=prefs.approved[id]?"Revisada y aprobada en casa ✓":"Marcar revisada y aprobada en casa";
    }
    var like=button("Me gusta",function(){if(prefs.liked[id])delete prefs.liked[id];else prefs.liked[id]=true;save();update();});
    var approve=button("Marcar revisada y aprobada en casa",function(){if(prefs.approved[id])delete prefs.approved[id];else prefs.approved[id]=true;save();update();});
    update();
    familyLookup(q,function(data){
      if(familyPanel!==ref)return;
      info=data;summary.textContent=familyLabel(data)+(data.source?" · "+data.source:"")+(data.scope?" · "+data.scope:"");
      var warnings=(data.warnings||[]).map(function(w){return familyWords[w];}).filter(Boolean);
      detail.textContent=warnings.length?"Avisos registrados: "+warnings.join(", ")+".":data.complete?
        "Sin avisos registrados de sexo, drogas, violencia ni miedo.":"No hay información suficiente sobre sexo, drogas, violencia y miedo.";
      if(data.imdb && /^tt\d+$/.test(data.imdb)){
        guide=button("Consultar guía de padres en IMDb",function(){
          var url="https://www.imdb.com/title/"+info.imdb+"/parentalguide/";
          function showLink(){detail.textContent=url;}
          if(window.webOS&&webOS.service)webOS.service.request("luna://com.webos.applicationManager",{method:"launch",parameters:{id:"com.webos.app.browser",params:{target:url}},onFailure:showLink});
          else showLink();
        });
      }
    });
  }else{
    var ages=[null,0,7,12,13,15,16,18], modes=["clear","rated","approved"];
    var labels={clear:"Sin avisos registrados",rated:"Con clasificación",approved:"Revisadas en casa"};
    var age=button("",function(){prefs.ceiling=ages[(ages.indexOf(prefs.ceiling)+1)%ages.length];save();refresh();});
    var filter=button("",function(){prefs.filter=modes[(modes.indexOf(prefs.filter)+1)%modes.length];save();refresh();});
    function matches(){return familyOrdered(catalogItems(),prefs).filter(function(x){return familyAllowed(x,familyRead(familyQuery(x,null)),prefs);});}
    var results=button("",function(){var list=matches();if(!list.length)return;close();Nn("En familia",list,null,null,"En familia");});
    var scan=button("Consultar más títulos",function(){
      if(ref.fetching)return;
      var queue=familyOrdered(catalogItems(),prefs).filter(function(x){return !familyRead(familyQuery(x,null));}).slice(0,8);
      ref.fetching=true;
      function next(){if(familyPanel!==ref)return;var x=queue.shift();if(!x){ref.fetching=false;refresh();return;}
        scan.textContent="Consultando · "+x.title;familyLookup(familyQuery(x,null),function(){if(familyPanel===ref){refresh();setTimeout(next,200);}});}
      next();
    });
    function refresh(){
      summary.textContent="Elige qué ver juntos";
      detail.textContent="Se ordena por tus «Me gusta», favoritos e historial. Una ficha incompleta queda fuera del filtro sin avisos.";
      age.textContent="Edad máxima · "+(prefs.ceiling==null?"Sin límite":prefs.ceiling===0?"Todas las edades":prefs.ceiling+" años");
      filter.textContent="Filtro · "+labels[prefs.filter];
      results.textContent="Ver resultados · "+matches().length;
      if(!ref.fetching)scan.textContent="Consultar más títulos";
    }
    refresh();
    if (!matches().length) initialScan=scan._activate;
  }
  button("Volver",close);
  Dt.open("familyGuide",overlay,{returnFocus:oldFocus,initialFocus:buttons[0],onClose:function(){familyPanel=null;if(overlay.parentNode)overlay.parentNode.removeChild(overlay);}});
  if (initialScan) initialScan();
}

function familyKeyDown(e) {
  if (!familyPanel) return false;
  var key = e.keyCode || e.which;
  if (key === 461 || key === 27 || key === 8 || e.key === "Back") {
    Pt = Date.now(); At = Pt + 250; Dt.close();
  } else if (key === 13 && Z.focus && Z.focus._activate) Z.focus._activate();
  else if (key >= 37 && key <= 40 && Z.focus && Z.focus._onMove) {
    Z.focus._onMove(["left","up","right","down"][key-37]);
  } else return false;
  e.preventDefault(); return true;
}

function enableNativeSearch(input) {
  input.readOnly = false;
  input.placeholder = "Buscar con texto o voz del teclado LG";
  input._activate = function () { St(input); input.focus(); };
  input.onclick = function (event) { event.stopPropagation(); input._activate(); };
  var submit = input.onkeydown;
  input.onkeydown = function (event) {
    var code = event.which || event.keyCode;
    if (code === 461 || code === 27 || event.key === "Back") {
      input.blur();
      Pt = Date.now(); At = Pt + 250;
      event.preventDefault(); event.stopPropagation(); return;
    }
    if (event.isComposing || code === 229) { event.stopPropagation(); return; }
    if (code === 40) { input.blur(); return; }
    event.stopPropagation();
    if (code === 13) submit.call(input,event);
  };
}
