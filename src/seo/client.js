import pages from "./pages.json";
const root=document.documentElement;
const help=root.dataset.view==="help";
const shell=document.querySelector("#rpShell");
if(shell){
 shell.replaceWith(shell.content);
 document.querySelector("#studioHome").hidden=true;
 document.body.classList.add("rpStarting");
}
const intro=document.querySelector("#rpIntro");
const canonical=document.querySelector('link[rel="canonical"]');
const schema=document.querySelector('script[type="application/ld+json"]');
function sync(){
 const code=root.lang;
 if(!Object.hasOwn(pages,code))return;
 const [,heading,summary,manual,about]=pages[code];
 const path="/"+code+"/"+(help?"help.html":"");
 const url=new URL(path,canonical.href).href;
 const title=help?manual:"RamyaPaint | "+heading;
 const description=help?about:summary;
 if(location.pathname!==path && /^https?:$/.test(location.protocol))
   history.replaceState(history.state,"",path+location.search+location.hash);
 document.title=title;
 canonical.href=url;
 document.querySelector('meta[name="description"]').content=description;
 for(const [key,value] of Object.entries({title,description,url}))
   document.querySelector('meta[property="og:'+key+'"]').content=value;
 schema.textContent=JSON.stringify({...JSON.parse(schema.textContent),name:help?manual:"RamyaPaint",description,inLanguage:code,url});
 if(help){
   document.querySelector("#rpBack").href="/"+code+"/";
   document.querySelector("h1").textContent=manual;
 }else{
   intro.querySelector("h1").textContent="RamyaPaint · "+heading;
   intro.querySelector("p").textContent=summary;
   const link=intro.querySelector("a");
   link.href="/"+code+"/help.html";
   link.textContent=manual;
   document.querySelector(".rpWrap")?.append(intro);
 }
 for(const a of (intro||document).querySelectorAll(".rpLanguages a")){
  if(a.lang===code)a.setAttribute("aria-current","page");
  else a.removeAttribute("aria-current");
 }
}
window.addEventListener("rpHomeRendered",sync);
window.addEventListener("paintlanguage",()=>queueMicrotask(sync));
window.addEventListener("DOMContentLoaded",sync);
