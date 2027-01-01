import {readFileSync as read} from "node:fs";
import {build} from "esbuild";
const json=f=>JSON.parse(read(f,"utf8"));
const pages=json("src/seo/pages.json");
const codes=Object.keys(pages);
const esc=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
const headings=["新規作成","ブラシ","仕上がりプレビュー","レイヤー設定","写真","文字","ノート","保存とバックアップ","通信なし","保存先とバックアップ","キーボードショートカット","言語"];
const origin=new URL(process.env.PAINT_SITE_URL||"https://ramyapaint.ratolab.uk/");
if(origin.protocol!=="https:"||origin.href!==origin.origin+"/")throw Error("PAINT_SITE_URL must be an HTTPS origin");
const base=origin.href;
export async function generate({publish,index,help,guide,meta,guideTranslations}){
 const urls=[];
 for(const helpPage of [false,true]){
  const suffix=helpPage?"help.html":"";
  const path=lang=>(lang?lang+"/":"")+suffix;
  const alternates=[...codes,""].map(lang=>`<link rel="alternate" hreflang="${lang||"x-default"}" href="${base+path(lang)}">`).join("\n");
  for(const lang of ["",...codes]){
   const code=lang||"en",[,heading,summary,manual,about,first,lab]=pages[code];
   const table=json("src/i18n/locales/"+code+".json");
   const t=k=>esc(table[k]||k);
   const url=base+path(lang);
   const title=helpPage?manual:"RamyaPaint | "+heading;
   const description=helpPage?about:summary;
   urls.push(url);
   const schema={"@context":"https://schema.org","@type":helpPage?"WebPage":"WebApplication",name:helpPage?manual:"RamyaPaint",url,inLanguage:code,description,...(helpPage?{}:{applicationCategory:"DesignApplication",operatingSystem:"Any",browserRequirements:"JavaScript"})};
   const head=`<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
${alternates}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="RamyaPaint">
<meta property="og:image" content="${base}icon-512.png">
<meta name="twitter:card" content="summary">
<script type="application/ld+json">${JSON.stringify(schema).replaceAll("<","\\u003c")}</script>
<link rel="stylesheet" href="/seo.css">
${helpPage?"":meta}`;
   let html=(helpPage?help:index).replace('<html lang="ja">',`<html lang="${code}" data-route="${lang}" data-view="${helpPage?"help":"app"}">`)
    .replace(/<title>.*?<\/title>/,()=>head)
    .replaceAll('href="./','href="/').replaceAll('src="./','src="/')
    .replace('<script src=', '<script src="/seo.js"></script>\n<script src=');
   if(helpPage){
    const [intro,...sections]=guideTranslations[code]||[];
    if(code!=="ja")sections[0]=first;
    const translated=code==="ja"?guide:`<div class="guide"><div class="guideIntro">${esc(intro)}</div><input id="findHelp" type="search" aria-label="${t("使い方を検索")}" placeholder="${t("使い方を検索")}"><p id="noHelp" hidden>${t("該当なし")}</p>${sections.map((s,i)=>`<details><summary>${t(headings[i])}</summary><p>${esc(s)}</p></details>`).join("")}</div>`;
    html=html.replace(guide,()=>translated+'<template id="guideJa">'+guide+'</template>')
      .replace(/<h1>.*?<\/h1>/,()=>'<h1>'+esc(manual)+'</h1>')
      .replace('<a href="/index.html">作品を開く',`<a id="rpBack" href="/${lang?lang+"/":""}">${t("作品を開く")}`)
      .replaceAll('="言語"',`="${t("言語")}"`);
   }else{
    const intro=`<footer id="rpIntro"><h1>RamyaPaint · ${esc(heading)}</h1><p>${esc(summary)}</p><div class="rpLinks"><a href="/${lang?lang+"/":""}help.html">${esc(manual)}</a><a id="rpLab" href="https://ratolab.uk/" target="_blank" rel="noopener noreferrer">${esc(lab)}<span aria-hidden="true"> ↗</span></a></div><small>© 2027 Rato Lab</small></footer>`;
    html=html.replace('<section id="studioHome" hidden></section>',()=>'<section id="studioHome">'+intro+'</section>')
      .replace('<header>', '<template id="rpShell"><header>')
      .replace('<script src="/seo.js">','</template><script src="/seo.js">')
      .replace('class="rpStarting"','class="rpWeb"');
   }
   publish(path(lang)+(helpPage?"":"index.html"),html);
  }
 }
 const bundle=await build({entryPoints:["src/seo/client.js"],bundle:true,minify:true,write:false});
 publish("seo.js",bundle.outputFiles[0].text);
 publish("seo.css",read("src/seo/seo.css","utf8"));
 publish("sitemap.xml",'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(url=>"<url><loc>"+url+"</loc></url>").join("\n")+"\n</urlset>");
 publish("robots.txt","User-agent: *\nAllow: /\nSitemap: "+base+"sitemap.xml\n");
}
