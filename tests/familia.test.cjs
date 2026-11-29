const assert = require("node:assert/strict");
const {test}=require("node:test");
const {summarizeRegister, chooseEntity}=require("../scripts/family-source.cjs");
const vm = require("node:vm");
const {readFileSync} = require("node:fs");

function familyUI() {
  const app = {ne: () => ({}), ae: {history:[]}, Z: {favs:{}}};
  vm.runInNewContext(readFileSync(require.resolve("../scripts/family-ui.js"), "utf8"), app);
  return app;
}

test("El filtro estricto exige edad compatible y cuatro avisos documentados", () => {
  const {familyAllowed} = familyUI();
  const item = {id:"film"}, prefs = {ceiling:12, filter:"clear", approved:{}};
  const info = {age:7, label:"7+", warnings:[], complete:true};
  assert.equal(familyAllowed(item,info,prefs), true);
  for (const changes of [{age:16},{age:null},{complete:false},{warnings:["fear"]}]) {
    assert.equal(familyAllowed(item,{...info,...changes},prefs), false);
  }
});

test("Me gusta, favoritos e historial ordenan títulos de los mismos géneros", () => {
  const app = familyUI();
  app.ae.history=[{id:"m1"}];
  app.Z.favs.m2=true;
  const movies=["Drama","Aventura","Comedia","Drama","Aventura","Comedia"].map((genre,i) =>
    ({id:"m"+(i+1),genres:[genre]}));
  const sorted=app.familyOrdered(movies,{liked:{m3:true}});
  assert.deepEqual(Array.from(sorted,x=>x.id),["m3","m6","m2","m5","m1","m4"]);
});

test("El editor recibe composición y transcripciones sin duplicar el texto", () => {
  const app=familyUI();
  let focused=false, submitted=false, stopped=0;
  app.St=()=>{};
  const input={readOnly:true, focus(){focused=true;}, onkeydown(){submitted=true;}};
  app.enableNativeSearch(input);
  input._activate();
  assert.equal(focused,true);
  assert.equal(input.readOnly,false);
  const event={keyCode:229,isComposing:true,stopPropagation(){stopped++;}};
  input.onkeydown(event);
  assert.equal(submitted,false);
  input.onkeydown({...event,isComposing:false,keyCode:13});
  assert.equal(submitted,true);
  assert.equal(stopped,2);
});

test("El registro separa película, tráiler, año y edición; conserva el aviso más restrictivo",()=>{
  const rows=[
    {type:"trailer",name:"Alpha",year:2001,agelimit:0,warnings:[]},
    {type:"movie",name:"Alpha",year:2017,agelimit:0,warnings:[]},
    {type:"movie",name:"Alpha",year:2001,agelimit:7,warnings:["anxiety"]},
    {type:"movie",name:"Alpha",year:2001,agelimit:12,warnings:["violence"]}];
  const info=summarizeRegister(rows,["Alpha"],{title:"Alpha",year:2001});
  assert.equal(info.age,12);assert.deepEqual(info.warnings.sort(),["fear","violence"]);
});
test("Una ficha sin avisos informados no acredita ausencia; un capítulo no clasifica la serie entera",()=>{
  const item={type:"episode",series:"Alpha",season:2,episode:4,name:"Regreso",year:2024,agelimit:7};
  assert.equal(summarizeRegister([item],["Alpha"],{title:"Alpha",series:true,year:2020}),null);
  const r=summarizeRegister([item],["Alpha"],{title:"Alpha",series:true,season:2,episode:4,year:2020});
  assert.equal(r.warnings,null);
  assert.equal(summarizeRegister([{...item,agelimit:null}],["Alpha"],{title:"Alpha",series:true,season:2,episode:4}),null);
});
test("Una búsqueda ambigua no asigna una edad por parecido",()=>{
  assert.equal(chooseEntity({}, {title:"Alpha",year:2001}),null);
  assert.equal(summarizeRegister([{type:"movie",name:"Alpha 2",year:2001,agelimit:7}],["Alpha"],{title:"Alpha",year:2001}),null);
});
