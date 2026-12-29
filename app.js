'use strict';
const $=id=>document.getElementById(id);
const dash='—';
const number=n=>n==null?dash:n.toLocaleString('ru-RU');
const ratio=(a,b)=>a!=null&&b?a/b:null;
const pct=(a,b)=>ratio(a,b)==null?dash:Math.round(a*100/b)+'%';
const kd=x=>x.deaths?(x.kills/x.deaths).toFixed(2):dash;
const index=x=>x.deaths?Math.round(x.kills*100/x.deaths):null;
const sum=(rows,k)=>rows.reduce((s,m)=>s+m[k],0);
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
function metrics(x){
 $('rating').textContent=number(index(x));
 const cells=[['K/D',kd(x)],['Убийства / смерти',number(x.kills)+' / '+number(x.deaths)],
 ['В голову',pct(x.hs,x.kills)],['Победы',pct(x.wins,x.matches)],
 ['Урон за раунд',ratio(x.damage,x.rounds)==null?dash:number(Math.round(x.damage/x.rounds))]];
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
 const map=$('map').value;
 const items=rows.filter(row=>!map||row.map.trim().toLowerCase()===map).slice(-Number($('period').value)),n=items.length;
 $('source').textContent=source+' · '+n;
 $('period').hidden=false;$('map').hidden=false;
 const x=overall(items);x.matches=n;x.wins=items.filter(m=>m.result==='W').length;
 metrics(x);chart(items);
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
 group([matches[0].map,matches.length,pct(matches.filter(m=>m.result==='W').length,matches.length),kd(x),Math.round(x.damage/x.rounds)]);
 }
 const a=index(overall(items.slice(-5))),b=index(overall(items.slice(-10,-5)));
 $('change').textContent=n>=10&&a!=null&&b!=null?((a>b?'+':'')+(a-b)+' очк. за последние 5 игр'):'Для сравнения нужно 10 матчей';
 $('caption').textContent='Матчи';
 const list=$('list');list.replaceChildren();
 function line(cols,cls){
 const item=node('div','','item');
 cols.forEach((v,i)=>item.append(node('span',v,i===0?cls:'')));list.append(item);
 }
 line(['Исход','Карта','Дата','У / С','В голову','Индекс']);
 for(const m of items.slice().reverse()){
 line([{W:'Победа',L:'Поражение',D:'Ничья'}[m.result],m.map,m.date,m.kills+' / '+m.deaths,pct(m.hs,m.kills),number(index(m))],m.result==='W'?'win':m.result==='L'?'loss':'');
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
 $('notice').textContent='';$('fetch').textContent='Загрузить';return ++request;
}
function show(matches,label){
 reset();rows=matches;source=label;$('period').value='0';
 $('map').replaceChildren(new Option('Все карты',''));
 const maps=new Map(matches.map(m=>[m.map.trim().toLowerCase(),m.map.trim()]));
 for(const [key,label] of maps)$('map').add(new Option(label,key));
 render();
}
function account(data){
 $('source').textContent='Steam · '+data.id;
 $('map').hidden=true;$('period').hidden=true;$('maps').hidden=true;$('change').textContent='Все доступные данные';
 metrics(data);
 $('plot').replaceChildren(node('div','Матчей: '+number(data.matches)+' · Раундов: '+number(data.rounds)+' · MVP: '+number(data.mvp)),
 node('p','Часов в игре · '+number(data.seconds==null?null:Math.floor(data.seconds/3600))+'   /   Точность · '+pct(data.hits,data.shots)),
 node('p','Установок бомбы · '+number(data.plants)+'   /   Обезвреживаний · '+number(data.defuses)),
 node('p','Steam может учитывать игры из CS:GO. Для графика формы импортируйте матчи из CSV. Прочерк означает, что данных нет.'));
 $('caption').textContent='Убийства по оружию';
 const list=$('list');list.replaceChildren();
 for(const [name,total] of Object.entries(data.weapons).sort((a,b)=>b[1]-a[1])){
 const row=node('div',name.toUpperCase(),'weapons'),bar=node('progress','');
 bar.max=Math.max(1,...Object.values(data.weapons));bar.value=total;bar.setAttribute('aria-label',name);
 row.append(bar,node('b',number(total)));list.append(row);
 }
 if(!list.childElementCount)list.textContent='Steam не передал счётчики оружия.';
}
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
document.querySelector('form').onsubmit=async e=>{
 e.preventDefault();const token=reset();$('fetch').textContent='Запрос…';
 try{
 const r=await fetch('/steam',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile:e.target.querySelector('input').value})});
 const data=await r.json();if(token!==request)return;
 if(!r.ok){$('notice').textContent=data.error||'Проверьте ссылку и повторите запрос.';return}
 account(data);
 }catch{if(token===request)$('notice').textContent='Запустите python app.py и откройте адрес из терминала.'}
 finally{if(token===request)$('fetch').textContent='Загрузить'}
};
$('demo').click();
