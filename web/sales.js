"use strict";
const el=id=>document.getElementById(id), months=["Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec","Jan","Feb","Mar"];
const node=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x};
let chosen, filename;
async function request(path,method="GET",body){const r=await fetch(path,{method,credentials:"same-origin",cache:"no-store",...(body===undefined?{}:{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});const d=await r.json();if(!r.ok)throw Error(d.message);return d;}
function table(data){const t=node("table"),hr=node("tr");for(const s of ["Month","GHe Sm³","LHe L","Revenue INR"])hr.append(node("th",s));t.append(hr);data.forEach((d,i)=>{const tr=node("tr");for(const v of [months[i],d.ghe,d.lhe,d.revenue])tr.append(node("td",v===null?"—":typeof v==="number"?v.toLocaleString("en-IN",{maximumFractionDigits:2}):v));t.append(tr)});return t}
function calc(rows){const out=months.map(()=>({ghe:null,lhe:null,revenue:null}));for(const r of rows)r.months.forEach((p,i)=>{if(p){const k=r.product.toLowerCase();out[i][k]=(out[i][k]||0)+p[0];out[i].revenue=(out[i].revenue||0)+p[0]*p[1]}});return out}
function parse(s){const val=(r,c)=>{let a=s[XLSX.utils.encode_cell({r:r-1,c:c-1})];if(a?.f)throw Error("Input cells must contain values, not formulas.");return a?.v??null};
 if(s.B2?.v!=="India Helium — transfill sales plan"||s.I7?.v!=="Apr 2027"||s.AP7?.v!=="Mar 2028")throw Error("Use the current transfill template.");
 let result=[];
 for(const [start,end,product] of [[10,49,"GHe"],[53,72,"LHe"]])for(let r=start;r<=end;r++){
 const a=[2,3,4,5].map(c=>val(r,c)), m=months.map((_,i)=>[val(r,9+3*i),val(r,10+3*i)]);
 if(a.every(v=>v===null)&&m.every(p=>p.every(v=>v===null)))continue;
 if(a.some(v=>typeof v!=="string"||!v.trim()))throw Error("Row "+r+": complete customer, grade, region and type.");
 const plan=m.map(p=>{if(p.every(v=>v===null))return null;if(p.some(v=>typeof v!=="number"||!Number.isFinite(v)||v<0))throw Error("Row "+r+": enter both numeric volume and ASP.");return p});
 if(!plan.some(p=>p!==null))throw Error("Row "+r+": enter a monthly plan.");
 result.push({customer:a[0],grade:a[1],region:a[2],business:a[3],product,months:plan});}
 if(!result.length)throw Error("No customer rows entered.");return result}
async function load(){const d=await request("/api/transfill");el("identity").textContent=d.name+" · "+d.role;el("upload").hidden=d.role!=="contributor";el("plans").replaceChildren();if(!d.plans.length)el("plans").append(node("p","No plans submitted."));for(const p of d.plans){const a=node("article");a.append(node("h3",p.owner+" · "+p.status),node("p",p.file),table(p.months));const details=node("details");details.append(node("summary","Customer lines ("+p.rows.length+")"));for(const r of p.rows){details.append(node("p",r.customer+" · "+r.product+" · "+r.grade+" · "+r.region+" · "+r.business));details.append(table(calc([r])))}a.append(details);if(d.role!=="contributor"&&p.status==="Submitted")for(const status of ["Approved","Changes requested"]){const b=node("button",status);b.onclick=async()=>{try{await request("/api/transfill/review","POST",{id:p.id,revision:p.revision,status});await load()}catch(e){el("message").textContent=e.message}};a.append(b)}el("plans").append(a)}}
el("file").onchange=async()=>{chosen=null;el("submit").disabled=true;el("preview").replaceChildren();try{const f=el("file").files[0];if(!f||!f.name.toLowerCase().endsWith(".xlsx")||f.size>5e6)throw Error("Choose an XLSX file under 5 MB.");const w=XLSX.read(await f.arrayBuffer(),{type:"array"});if(!w.Sheets["Sales Plan"])throw Error("Missing Sales Plan sheet.");chosen=parse(w.Sheets["Sales Plan"]);filename=f.name;el("preview").append(node("h3","Preview · "+chosen.length+" rows"),table(calc(chosen)));el("submit").disabled=false;el("message").textContent=""}catch(e){el("message").textContent=e.message}};
el("submit").onclick=async()=>{el("submit").disabled=true;try{await request("/api/transfill","PUT",{file:filename,rows:chosen});chosen=null;el("preview").replaceChildren();el("file").value="";el("message").textContent="Submitted for review.";await load()}catch(e){el("message").textContent=e.message;el("submit").disabled=false}};
load().catch(e=>el("message").textContent=e.message);
