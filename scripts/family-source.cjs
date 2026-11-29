// Runs in the app's webOS service, where HTTPS requests do not depend on browser CORS.
var familySource = (function () {
  var https = require("https");
  function norm(value) {
    var s = String(value || "").toLowerCase();
    if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g,"");
    return s.replace(/[^a-z0-9\u00c0-\uffff]+/g," ").trim();
  }
  function get(host, path, cb) {
    var done = false, total = 0, chunks = [];
    function finish(error, value) { if (!done) {done = true; cb(error,value);} }
    var req = https.get({hostname:host,path:path,headers:{"User-Agent":"XuperTV-LGOS/1.0 (https://github.com/info-kindai-pro/xupertv-peru)",Accept:"application/json"}}, function (res) {
      if (res.statusCode !== 200) { res.resume(); return finish(new Error("HTTP "+res.statusCode)); }
      res.on("data",function (chunk) {
        total += chunk.length;
        if (total > 6*1024*1024) {finish(new Error("Respuesta demasiado grande")); req.abort();}
        else chunks.push(chunk);
      });
      res.on("aborted",function(){finish(new Error("Consulta interrumpida"));});
      res.on("error",finish);
      res.on("end",function(){if(!done) {var data;try {data=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch(e){return finish(e);}finish(null,data);}});
    });
    req.on("error",finish);
    req.setTimeout(6500,function(){finish(new Error("Fuente sin respuesta"));req.abort();});
  }
  function wiki(params, cb) {
    var qs=Object.keys(params).map(function(k){return k+"="+encodeURIComponent(params[k]);});
    get("www.wikidata.org","/w/api.php?format=json&"+qs.join("&"),cb);
  }
  function values(entity,p) {
    return ((entity.claims||{})[p]||[]).filter(function(x){return x.rank!=="deprecated"&&x.mainsnak&&x.mainsnak.datavalue;})
      .map(function(x){return x.mainsnak.datavalue.value;});
  }
  function names(e) {
    var all=[];
    ["en","mul","es","fi"].forEach(function(lang){
      var label=(e.labels||{})[lang]; if(label) all.push(label.value);
      ((e.aliases||{})[lang]||[]).forEach(function(a){all.push(a.value);});
    });
    values(e,"P1476").forEach(function(t){if(t.text)all.push(t.text);});
    return all;
  }
  function chooseEntity(entities,q) {
    var matches=Object.keys(entities).map(function(k){return entities[k];}).filter(function(e){
      var kinds=values(e,"P31").map(function(x){return x.id;});
      var allowed=q.series?["Q5398426","Q1259759","Q581714","Q117467246"]:["Q11424","Q506240","Q24869","Q202866","Q1261214"];
      if (!kinds.some(function(k){return allowed.indexOf(k)>=0;})) return false;
      if (!names(e).some(function(t){return norm(t)===norm(q.title);})) return false;
      var dates=values(e,q.series?"P580":"P577");
      if(!dates.length && q.series)dates=values(e,"P577");
      return !q.year||dates.some(function(d){return Number(String(d.time||"").slice(1,5))===q.year;});
    });
    return matches.length===1?matches[0]:null;
  }
  function summarizeRegister(rows, alternatives, q) {
    var wanted=alternatives.map(norm), ages=[], warnings=[], complete=true, years={}, dates=[];
    (Array.isArray(rows)?rows:[]).forEach(function(r){
      var episodic=q.series&&q.season&&q.episode;
      if(r.type!==(q.series?(episodic?"episode":"series"):"movie"))return;
      if(q.series&&episodic&&(Number(r.season)!==q.season||Number(r.episode)!==q.episode))return;
      var titles=episodic?[r.series]:[r.name,r.nameFi,r.nameSv];
      if(!titles.some(function(n){return n&&wanted.indexOf(norm(n))>=0;}))return;
      if(!episodic && q.year && Number(r.year)!==q.year)return;
      if(r.year)years[r.year]=true;
      if(r.agelimit==null||r.agelimit===""||[0,7,12,16,18].indexOf(Number(r.agelimit))<0)return;
      ages.push(Number(r.agelimit));
      if(r.registrationDate)dates.push(r.registrationDate);
      if(!Array.isArray(r.warnings)){complete=false;return;}
      r.warnings.forEach(function(s){
        var category={anxiety:"fear",violence:"violence",sex:"sex",drugs:"drugs"}[s];
        if(!category){complete=false;return;}
        if(warnings.indexOf(category)<0)warnings.push(category);
      });
    });
    if(!ages.length||Object.keys(years).length>1)return null;
    var age=Math.max.apply(null,ages);
    return {age:age,label:age?age+"+":"Todas las edades",source:"Registro IKLU",country:"Finlandia",
      warnings:complete||warnings.length?warnings:null,complete:complete,scope:q.episode?"Episodio":q.series?"Serie":"Película"};
  }
  function certificate(e, cb) {
    var options=[["P2629","BBFC","Reino Unido"],["P1981","FSK","Alemania"],["P1657","MPA","EE. UU."]];
    var choice,ids;
    for(var i=0;i<options.length;i++){
      ids=values(e,options[i][0]).map(function(v){return v.id;}).filter(Boolean);
      if(ids.length){choice=options[i];break;}
    }
    if(!choice)return cb(null,null);
    wiki({action:"wbgetentities",ids:ids.join("|"),props:"labels",languages:"en"},function(err,data){
      if(err)return cb(err);
      var found=[];
      Object.keys(data.entities||{}).forEach(function(k){
        var label=(data.entities[k].labels||{}).en;
        if(!label)return;
        var code=label.value.replace(/^FSK\s+/i,"").replace(/\s+certificate$/i,"").trim();
        var num=/^(0|6|7|12|15|16|18)(?:A)?$/.exec(code);
        var age=num?Number(num[1]):({U:0,G:0,"PG-13":13,"NC-17":18})[code];
        found.push({label:code,age:age==null?null:age});
      });
      if(!found.length || found.some(function(v){return v.label!==found[0].label;}))return cb(null,null);
      var out=found[0];
      out.country=choice[2];out.source=choice[1]+" · Wikidata";out.complete=false;out.warnings=null;out.scope="Título";
      cb(null,out);
    });
  }
  function lookup(input,cb) {
    var title=String(input.title||"").trim().slice(0,160);
    if(!title)return cb(new Error("Falta el título"));
    var q={title:title,year:Number(input.year)||0,series:input.series===true,season:Number(input.season)||0,episode:Number(input.episode)||0};
    // Keep type, year and exact names as independent identity checks.
    var search=title.replace(/["|:]/g," ")+" haswbstatement:P31="+(q.series?"Q5398426":"Q11424");
    function find(typed) {
      var query=typed?{action:"query",list:"search",srsearch:search,srlimit:6,srprop:"",uselang:"es"}:
        {action:"wbsearchentities",search:title,language:"es",limit:6};
      wiki(query,function(err,res){
        var rows=typed?(res&&res.query&&res.query.search):(res&&res.search);
        var ids=(rows||[]).map(function(x){return typed?x.title:x.id;}).filter(function(x){return /^Q\d+$/.test(x);});
        function found(entity,error){if(!entity&&!error&&typed===q.series)find(!typed);else resolve(entity,error);}
        if(!ids.length)return found(null,err);
        wiki({action:"wbgetentities",ids:ids.join("|"),props:"labels|aliases|claims",languages:"en|es|fi|mul"},function(e,data){
          found(data?chooseEntity(data.entities||{},q):null,e);
        });
      });
    }
    find(q.series);
    function resolve(entity,wikiErr){
      var alternatives=entity?names(entity):[title], en=entity&&(entity.labels.en||entity.labels.mul);
      var imdb=entity&&values(entity,"P345")[0];
      if(!/^tt[0-9]+$/.test(imdb||""))imdb=null;
      var path="/agelimit/"+encodeURIComponent(en?en.value:title)+"?count=100&type="+(q.series?(q.episode?"episode":"series"):"movie");
      if(q.year&&!(q.series&&q.episode))path+="&year="+q.year;
      get("luokittelu.kavi.fi",path,function(regErr,data){
        var reg=summarizeRegister(data,alternatives,q);
        function send(info,failed){
          if(info){info.imdb=imdb;return cb(null,info);}
          cb(null,{age:null,label:null,warnings:null,complete:false,imdb:imdb,unavailable:!!failed});
        }
        if(reg)return send(reg);
        if(!entity)return send(null,regErr||wikiErr);
        certificate(entity,function(e,info){
          if(info && q.series)info.scope="Serie";
          send(info,e||regErr);
        });
      });
    }
  }
  return {lookup:lookup,summarizeRegister:summarizeRegister,chooseEntity:chooseEntity};
})();
module.exports.familyLookup=familySource.lookup;
module.exports.summarizeRegister=familySource.summarizeRegister;
module.exports.chooseEntity=familySource.chooseEntity;
