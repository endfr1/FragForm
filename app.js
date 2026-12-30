'use strict';
const $=id=>document.getElementById(id);
const dash='—';
const number=n=>n==null?dash:n.toLocaleString('ru-RU');
const ratio=(a,b)=>a!=null&&b?a/b:null;
const pct=(a,b)=>ratio(a,b)==null?dash:Math.round(a*100/b)+'%';
const kd=x=>x.deaths?(x.kills/x.deaths).toFixed(2):dash;
const index=x=>x.deaths?Math.round(x.kills*100/x.deaths):null;
const sum=(rows,k)=>rows.some(m=>m[k]==null)?null:rows.reduce((s,m)=>s+m[k],0);
function damage(rows){
 let total=0,n=0;
 for(const m of rows){
   if(!m.rounds)continue;
   if(m.damage!=null)total+=m.damage;
   else if(m.adr!=null)total+=m.adr*m.rounds;
   else continue;
   n+=m.rounds;
 }
 return n?String(Math.round(total/n)):dash
}
function headshots(items){
 if(items.every(m=>m.hs!=null))return pct(sum(items,'hs'),sum(items,'kills'));
 let weight=0,kills=0;
 for(const m of items){
   if(m.hs==null&&m.hsPercent==null)continue;
   weight+=m.hs==null?m.hsPercent*m.kills:m.hs*100;kills+=m.kills;
 }
 return kills?'≈'+Math.round(weight/kills)+'%':dash;
}
function wins(items){return pct(items.filter(m=>m.result==='W').length,items.filter(m=>m.result!=='?').length)}

const overall=rows=>Object.fromEntries(['kills','deaths','rounds','hs','damage'].map(k=>[k,sum(rows,k)]));
const node=(tag,txt,cls='')=>{
 const n=document.createElement(tag);n.textContent=txt;n.className=cls;return n;
};
const example=[12,18,16,23,17,11,21,19,25,18,22,24].map((kills,i)=>({
 date:'2026-04-'+String(i+1).padStart(2,'0'),map:['Mirage','Nuke','Inferno','Ancient'][i%4],
 kills,deaths:[17,13,17,17,16,16,17,12,16,15,17,13][i],hs:Math.floor(kills*.52),
 rounds:22,damage:kills*91+105,result:kills>17?'W':'L'
}));
let rows=[],source='',request=0;
function metrics(x,items){
 $('rating').textContent=number(index(x));
 const cells=[['K/D',kd(x)],['Убийства / смерти',number(x.kills)+' / '+number(x.deaths)],
 ['В голову',headshots(items)],['Победы',wins(items)],
 ['Урон за раунд',damage(items)]];
 $('metrics').replaceChildren(...cells.map(([label,value])=>{
 const m=node('div',label,'metric');m.append(node('b',value));return m;
 }));
}
function chart(items){
 const scores=items.map(index),max=Math.max(140,...scores);
 const plot=$('plot'),start=node('div','Индекс по матчам');
 const current=node('span','');
 start.append(current);
 const title='Пик '+number(scores.every(s=>s===null)?null:Math.max(...scores));
 current.textContent=title;
 const dates=node('div',items[0].date);dates.append(node('span',items.at(-1).date));
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 620 170');svg.setAttribute('preserveAspectRatio','none');
 svg.setAttribute('aria-hidden','true');
 function shape(tag,attrs){
 const el=document.createElementNS(svg.namespaceURI,tag);
 for(const [name,v] of Object.entries(attrs))el.setAttribute(name,v);
 svg.append(el);return el;
 }
 for(const y of [16,62,108,154])shape('path',{d:'M0 '+y+'H620',stroke:'#384845','stroke-dasharray':'4 5'});
 const baseline=154-100/max*138;
 shape('path',{d:'M0 '+baseline+'H620',stroke:'#80918a','stroke-dasharray':'6 5'});
 const dots=[];
 let prev;
 scores.forEach((val,i)=>{
 if(val==null){prev=null;return}
 const x=scores.length===1?310:7+606*i/(scores.length-1),y=154-val/max*138;
 if(prev)shape('path',{d:'M'+prev+' L'+x+' '+y,stroke:'#c5fa5c','stroke-width':3,fill:'none'});
 const dot=shape('circle',{cx:x,cy:y,r:scores.length>60?2:5,fill:'#c5fa5c',stroke:'#141c1c','stroke-width':2});
 dots[i]=dot;
 const tip=document.createElementNS(svg.namespaceURI,'title');tip.textContent=items[i].date+' · '+items[i].map+' · '+val;dot.append(tip);
 prev=x+' '+y;
 });
 let active;
 function focus(i){
   if(active)active.setAttribute('r',scores.length>60?2:5);
   active=dots[i];
   if(active)active.setAttribute('r',8);
   current.textContent=items[i]?items[i].map+' · '+items[i].date+' · '+number(scores[i]):title;
 }
 svg.onpointermove=svg.onpointerdown=e=>{
   const rect=svg.getBoundingClientRect();
   const portion=Math.min(1,Math.max(0,((e.clientX-rect.left)/rect.width*620-7)/606));
   focus(Math.round(portion*(items.length-1)));
 };
 svg.onpointerleave=()=>focus(-1);
 plot.replaceChildren(start,svg,dates);
}
function render(){
 const map=$('map').value,mode=$('mode').value;
 const items=rows.filter(row=>(!mode||row.mode===mode)&&(!map||row.map.trim().toLowerCase()===map)).slice(-Number($('period').value)),n=items.length;
 $('source').textContent=source+' · '+n;
 $('period').hidden=false;$('map').hidden=false;$('mode').hidden=$('mode').options.length<3;
 const x=overall(items);x.matches=n;x.wins=items.filter(m=>m.result==='W').length;
 metrics(x,items);chart(items);
 const totals=new Map();
 for(const m of items)for(const [name,n] of Object.entries(m.weapons||{}))totals.set(name,(totals.get(name)||0)+n);
 $('weapons').replaceChildren(...[...totals].sort((a,b)=>b[1]-a[1]).map(([name,n])=>node('span',name.toUpperCase()+' · '+n)));
 
 $('maps').hidden=false;
 const groups=new Map();
 for(const row of items){
 const key=row.map.trim().toLocaleLowerCase();
 if(!groups.has(key)) groups.set(key,[]);
 groups.get(key).push(row);
 }
 const summary=$('summary');summary.replaceChildren();
 function group(cols){
 const line=node('div','','maprow');
 for(const value of cols)line.append(node('span',value));
 summary.append(line);
 }
 group(['Карта','Игры','Победы','K/D','Урон / раунд']);
 for(const matches of [...groups.values()].sort((a,b)=>b.length-a.length)){
 const x=overall(matches);
 group([matches[0].map,matches.length,wins(matches),kd(x),damage(matches)]);
 }
 const a=index(overall(items.slice(-5))),b=index(overall(items.slice(-10,-5)));
 $('change').textContent=n>=10&&a!=null&&b!=null?((a>b?'+':'')+(a-b)+' очк. за последние 5 игр'):'Для сравнения нужно 10 матчей';
 $('caption').textContent='Матчи';
 const list=$('list');list.replaceChildren();
 function line(cols,cls){
 const item=node('div','','item');
 cols.forEach((v,i)=>item.append(node('span',v,i===0?cls:'')));list.append(item);
 }
 line(['Исход','Карта / режим','Дата UTC','У / С / П','В голову','Индекс']);
 for(const m of items.slice().reverse()){
 line([{W:'Победа',L:'Поражение',D:'Ничья','?':'—'}[m.result]+(m.score?' '+m.score:''),m.map+(m.mode?' · '+m.mode:'')+(m.mapRank?' · ранг '+m.mapRank:'')+(m.rating?' · '+m.rating:''),m.date+(m.dateSource==='file'?'*':''),m.kills+' / '+m.deaths+' / '+number(m.assists),m.hsPercent!=null?m.hsPercent+'%':pct(m.hs,m.kills),number(index(m))],m.result==='W'?'win':m.result==='L'?'loss':'');
 }
}
function parseCSV(text){
 const [head,...lines]=text.trim().split(/\r?\n/);
 if(head!=='date,map,kills,deaths,hs,rounds,damage,result'||!lines.length||lines.length>500)
 throw Error('Нужно от 1 до 500 матчей с заголовком из образца CSV.');
 return lines.map((line,i)=>{
 const parts=line.split(','),[date,map,k,d,h,r,damage,result]=parts;
 if(parts.length!==8||!/^\d{4}-\d\d-\d\d$/.test(date)||isNaN(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
 !map.trim()||map.length>40||![k,d,h,r,damage].every(v=>/^\d{1,6}$/.test(v))||+r<1||+h>+k||!['W','L','D'].includes(result))
 throw Error('Проверьте строку '+(i+2)+' по образцу CSV.');
 return {date,map,kills:+k,deaths:+d,hs:+h,rounds:+r,damage:+damage,result};
 }).sort((a,b)=>a.date.localeCompare(b.date));
}
function reset(){
 $('notice').textContent='';$('fetch').textContent='Синхронизировать';return ++request;
}
function show(matches,label,live=false){
 $('live').hidden=!live;
 for(const id of ['board','metrics','caption','weapons'])$(id).hidden=false;
 
 reset();rows=matches;source=label;$('period').value='0';
 $('map').replaceChildren(new Option('Все карты',''));
 $('mode').replaceChildren(new Option('Все режимы',''));
 for(const mode of new Set(matches.map(m=>m.mode).filter(Boolean)))$('mode').add(new Option(mode,mode));
 populateMaps();
 render();
}
function populateMaps(){
 $('map').replaceChildren(new Option('Все карты',''));
 const maps=new Map(rows.filter(m=>!$('mode').value||m.mode===$('mode').value).map(m=>[m.map.trim().toLowerCase(),m.map.trim()]));
 for(const [key,label] of maps)$('map').add(new Option(label,key));
}
$('mode').onchange=()=>{populateMaps();render()};
$('period').onchange=render;
$('map').onchange=render;
$('demo').onclick=()=>show(example,'Демо · Матчи');
$('file').onclick=()=>$('csv').click();
$('csv').onchange=async()=>{
 const file=$('csv').files[0];if(!file)return;
 $('csv').value='';const token=reset();
 try{
 if(file.size>200000)throw Error('Файл больше 200 КБ.');
 const values=parseCSV(await file.text());if(token===request)show(values,'CSV · Матчи');
 }catch(e){if(token===request)$('notice').textContent=e.message}
};
let selected='steam',active=null;
const names={steam:'Steam',demos:'Демозаписи',faceit:'FACEIT',leetify:'Leetify'};
function provider(key,keep=false){
 const feed=active.feeds[key];
 selected=key;
 const prevMap=$('map').value,prevPeriod=$('period').value,prevMode=$('mode').value;
 for(const btn of $('providers').children)btn.setAttribute('aria-pressed',String(btn.dataset.key===key));
 $('linked').hidden=key!=='leetify'||!feed.profile_url;
 $('leetProfile').href='https://leetify.com/public/profile/'+active.id;
 const ranks=$('ranks');ranks.replaceChildren();
 const face=active.feeds.faceit,leet=active.feeds.leetify,dm=active.feeds.demos;
 for(const [title,value] of [['FACEIT Elo',number(face.rating)],['Уровень FACEIT',number(face.level)],
   [leet.rating?'Premier · Leetify':'Premier · последняя демо',number(leet.rating||dm.rating)]]){
   const part=node('span',title+' ');part.append(node('b',value));ranks.append(part)
 }
 if(leet.rating&&key!=='leetify')$('linked').hidden=false;
 if(!feed.rows.length){
    for(const id of ['board','metrics','maps','caption','map','period','mode','weapons'])$(id).hidden=true;
    $('source').textContent=names[key]+' · Нет матчей';
    $('list').replaceChildren(node('p',feed.status||feed.warning||({
      demos:'Загрузите повтор в CS2, затем нажмите «Синхронизировать».',
      steam:'Для импорта из истории Steam подключите расширение FragForm в Chrome.'
    }[key]||'Нет доступных матчей CS2.')));
    return;
 }
 show(feed.rows,names[key],true);
 if(keep){
   if([...$('mode').options].some(o=>o.value===prevMode))$('mode').value=prevMode;
   populateMaps();
   $('period').value=prevPeriod;
   if([...$('map').options].some(o=>o.value===prevMap))$('map').value=prevMap;
   render();
 }
}
function populate(data,keep){
 const pool=['steam','faceit'].flatMap(k=>data.feeds[k].rows);
 if(pool.length&&data.feeds.faceit.rows.length&&data.feeds.steam.rows.length){
   names.combined='Steam + FACEIT';
   data.feeds={combined:{name:names.combined,rows:pool.sort((a,b)=>a.timestamp-b.timestamp)},...data.feeds};
 }
 active=data;
 $('valve').textContent=data.valve?.state && data.valve.state!=='off'
   ? 'Valve · '+data.valve.message+' Счёт и статистика берутся из таблиц Steam и повторов.' : '';
 document.querySelector('form input').value=data.id;
 $('live').hidden=false;
 $('feedInfo').replaceChildren();$('providers').replaceChildren();
 for(const [key,feed] of Object.entries(data.feeds)){
   const button=node('button',names[key]+' · '+feed.rows.length);
   button.dataset.key=key;
   button.onclick=()=>provider(key);
   $('providers').append(button);
   $('feedInfo').append(node('p',names[key]+' · '+(feed.warning||feed.status||('Матчей: '+feed.rows.length))));
 }
 $('syncTime').textContent='Проверено в '+new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
 provider(keep?selected:Object.keys(data.feeds).find(k=>data.feeds[k].rows.length)||'steam',keep);
}
async function refresh(profile,keep=false){
 const token=reset();$('fetch').textContent='Запрос…';
 try{
 const r=await fetch('/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile})});
 const data=await r.json();if(token!==request)return;
 if(!r.ok){$('notice').textContent=data.error||'Проверьте ссылку и повторите запрос.';return}
 populate(data,keep&&active?.id===data.id);
 }catch{if(token===request)$('notice').textContent='Не удалось связаться с FragForm. Оставьте окно приложения открытым.'}
 finally{if(token===request)$('fetch').textContent='Синхронизировать'}
}
document.querySelector('form').onsubmit=e=>{
 e.preventDefault();refresh(e.target.querySelector('input').value,true);
};
setInterval(()=>{if(active&&!$('live').hidden&&document.querySelector('form input').value===active.id)refresh(active.id,true)},900000);
window.addEventListener('fragform-ready',()=>{if(active&&!$('live').hidden)refresh(active.id,true)});
for(const id of ['board','maps','metrics','weapons'])$(id).hidden=true;
fetch('/profile').then(r=>r.json()).then(p=>{
 if(request)return;
 if(p.id){document.querySelector('form input').value=p.id;refresh(p.id)}
 else $('demo').click();
}).catch(()=>{if(!request)$('demo').click()});
