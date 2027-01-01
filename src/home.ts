import { updateSettings } from "./updates";
import { Brush, CircleHelp, Settings, Plus, Cloud, Image, ChevronRight, Globe, FolderOpen, Ellipsis } from "lucide";
import { $, click, icon, dialog, modal, esc, toast } from "./ui";
import { tr, language } from "./i18n";
import { io, native, type Entry } from "./store";
import { gallery, newWork, openRecent } from "./gallery";
import { save, saveMenu } from "./autosave";
import { addSupport } from "./support";
import { photoMenu } from "./tools";
import { fit } from "./viewport";
const labels = {
 ja:["ホーム","新しく描く","写真を開く","最近の作品","すべて見る","設定","作品を開く","詳細"],
 en:["Home","New drawing","Open photo","Recent works","View all","Settings","Open work","Details"],
 "zh-CN":["首页","新建画作","打开照片","最近的作品","查看全部","设置","打开作品","详情"],
 ko:["홈","새 그림","사진 열기","최근 작품","모두 보기","설정","작품 열기","상세 정보"],
 es:["Inicio","Nuevo dibujo","Abrir foto","Obras recientes","Ver todo","Ajustes","Abrir obra","Detalles"],
 "pt-BR":["Início","Novo desenho","Abrir foto","Obras recentes","Ver tudo","Configurações","Abrir obra","Detalhes"],
 hi:["होम","नया चित्र","फ़ोटो खोलें","हाल की कृतियाँ","सभी देखें","सेटिंग","कृति खोलें","विवरण"],
 ru:["Главная","Новый рисунок","Открыть фото","Недавние работы","Все работы","Настройки","Открыть работу","Подробнее"]
};
const home=$("#studioHome");
let rows:Entry[]=[];
let version=0, last=-1;
function report(){
 if(!native)return;
 const state=home.hidden || document.querySelector("dialog[open]") ? 0 : rows.length ? 2 : 1;
 if(last!==state){
   last=state;
   native.postMessage(JSON.stringify({action:"galleryVisibility",state}));
 }
}
function visible(on:boolean){
 home.hidden=!on;
 for(const el of document.querySelectorAll<HTMLElement>("body > header, body > main"))el.inert=on;
 report();
 if(!on)requestAnimationFrame(()=>fit());
}
async function refresh(){
 const epoch=++version;
 const list:Entry[]=await io("all");
 if(epoch!==version)return;
 rows=list.sort((a,b)=>b.updated-a.updated).slice(0,4);
 render();
}
export async function showHome(){
 if(!await save())return saveMenu();
 try{
  await refresh();
  visible(true);
  home.scrollTop=0;
 }catch{toast("端末の保存領域を確認してください")}
}
function age(t:number){
 const minutes=Math.floor((Date.now()-t)/60000);
 if(minutes>=10080)return new Date(t).toLocaleDateString(language);
 const fmt=new Intl.RelativeTimeFormat(language,{numeric:"auto"});
 if(minutes<1&&language==="ja")return "たった今";
 if(minutes<1)return fmt.format(0,"second");
 if(minutes<60)return fmt.format(-minutes,"minute");
 if(minutes<1440)return fmt.format(-Math.floor(minutes/60),"hour");
 return fmt.format(-Math.floor(minutes/1440),"day");
}
function render(){
 const [title,create,photo,recent,all,settings,open,details]=labels[language];
 const cloud=!$("#cloud").hidden;
 home.setAttribute("aria-label",title);
 brand($("header > strong"), title, returnHome);
 $("#home").title=title;
 $("#home").setAttribute("aria-label",title);
 home.innerHTML=`<div class="rpWrap">
 <div class="rpHead"><strong><i>${icon(Brush)}</i>RamyaPaint</strong>
 <button id="rpHelp" aria-label="${tr("使い方")}">${icon(CircleHelp)}</button>
 <button id="rpSettings" aria-label="${settings}">${icon(Settings)}</button></div>
 <button id="rpCreate"><i>${icon(Plus)}</i><span>${create}</span></button>
 <div class="rpActions"><button id="rpPhoto">${icon(Image)}${photo}</button>
 <button id="rpCloud">${cloud?icon(Cloud)+tr("クラウド"):icon(FolderOpen)+tr("作品一覧")}</button></div>
 <div class="rpCaption"><h2>${recent}</h2><button id="rpAll">${all}${icon(ChevronRight)}</button></div>
 <div class="rpCards"></div></div>`;
 brand($(".rpHead strong"),title,()=>{home.scrollTop=0});
 click("rpHelp",()=>$("#help").click());
 click("rpCreate",newWork);
 click("rpAll",gallery);
 click("rpCloud",()=>cloud?$("#cloud").click():gallery());
 click("rpPhoto",photoMenu);
 click("rpSettings",()=>{
   dialog(settings,`<button id="rpLanguage">${icon(Globe)}${tr("言語")} · ${language}</button>`);
   updateSettings();
   addSupport(modal);
   click("rpLanguage",()=>{modal.close();$("#language").click()});
 });
 rows.forEach(v=>{
  const card=document.createElement("div");
  card.innerHTML=`<button class="rpWork"><img alt=""><b>${esc(v.title)}</b><small>${age(v.updated)}</small></button>
  <button class="rpMore" aria-label="${details} · ${esc(v.title)}">${icon(Ellipsis)}</button>`;
  if(v.thumb)card.querySelector("img")!.src=v.thumb;
  const enter=async()=>{
    if(home.inert)return;
    home.inert=true;
    try{await openRecent(v)}catch{toast("作品情報が不正です")}finally{home.inert=false}
  };
  card.querySelector("button")!.onclick=enter;
  card.querySelector<HTMLButtonElement>(".rpMore")!.onclick=()=>{
   dialog(details,`<p style="overflow-wrap:anywhere">${esc(v.title)}</p><p>${v.w} × ${v.h} px · ${v.pageCount} ${tr("ページ")}</p><p>${new Date(v.updated).toLocaleString(language)}</p><button id="rpOpen" class="primary">${open}</button>`);
   click("rpOpen",()=>{modal.close();return enter()});
  };
  $(".rpCards").append(card);
 });
 window.dispatchEvent(new Event("rpHomeRendered"));
}
function brand(el:HTMLElement,title:string,go:()=>void){
 el.setAttribute("role","button");
 el.setAttribute("aria-label","RamyaPaint · "+title);
 el.title=title;
 el.tabIndex=0;
 el.style.cursor="pointer";
 el.onclick=go;
 el.onkeydown=e=>{
  if(e.key==="Enter"||e.key===" "){
   e.preventDefault();
   if(!e.repeat)go();
  }
 };
}

// Keep the editor in the same document. No work IDs or titles go into URLs.
const webHistory=!native && document.documentElement.dataset.view==="app";
let returning=false;
function enterEditor(){
 if(webHistory && history.state?.rpView!=="editor"){
  history.pushState({...history.state,rpView:"editor"},"");
 }
 visible(false);
}
function returnHome(){
 if(returning)return;
 if(webHistory && history.state?.rpView==="editor")history.back();
 else void showHome();
}
async function navigate(event:PopStateEvent){
 if(event.state?.rpView==="editor"){
  visible(false);
  window.dispatchEvent(new Event("rpHistorySync"));
  return;
 }
 if(event.state?.rpView!=="home" || !home.hidden || returning)return;
 returning=true;
 try{
  for(const d of document.querySelectorAll<HTMLDialogElement>("dialog[open]"))d.close();
  await showHome();
  if(history.state?.rpView==="editor")visible(false);
  else if(home.hidden)enterEditor(); // Failed save or storage read. Keep the editor.
  window.dispatchEvent(new Event("rpHistorySync"));
 }finally{ returning=false; }
}
export function setupHome(){
 if(webHistory){
  history.replaceState({...history.state,rpView:"home"},"");
  window.addEventListener("popstate",navigate);
 }
 click("home",returnHome);
 window.addEventListener("enterEditor",enterEditor);
 window.addEventListener("worksChanged",()=>{if(!home.hidden)void refresh()});
 window.addEventListener("paintlanguage",render);
 if(native){
  const observer=new MutationObserver(report);
  observer.observe(modal,{attributes:true,attributeFilter:["open"]});
  observer.observe(document.body,{childList:true});
 }
}
