const fs=require("node:fs"),assert=require("node:assert/strict");
const base=new URL(process.env.PAINT_SITE_URL||"https://ramyapaint.ratolab.uk").href;
const pages=require("./pages.json"), read=f=>fs.readFileSync("dist/"+f,"utf8");
const codes=["",...Object.keys(pages)], urls=[];
for (const lang of codes) for (const suffix of ["","help.html"]){
 const path=(lang?lang+"/":"")+suffix,code=lang||"en";
 const url=base+path, html=read(path+(suffix?"":"index.html"));
 urls.push(url);
 assert(html.includes('<html lang="'+code+'"'));
 assert(html.includes('<link rel="canonical" href="'+url+'">'));
 assert(html.includes('<meta property="og:url" content="'+url+'">'));
 assert(html.includes('<meta name="description" content="'+pages[code][suffix?4:2]+'">'));
 assert(html.includes('<h1>'));
 const ld=JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
 assert.equal(ld.url,url);
 for (const k of codes)assert(html.includes('hreflang="'+(k||'x-default')+'" href="'+base+(k?k+'/':'')+suffix+'"'));
 for(const [,file] of html.matchAll(/(?:src|href)="\/([^"]*)"/g))assert(fs.existsSync("dist/"+file),file);
}
const listed=Array.from(read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g),m=>m[1]);
assert.deepEqual(listed.sort(),urls.sort());
assert(read("robots.txt").includes(base+"sitemap.xml"));
console.log("SEO OK",base,listed.length,"URLs");
