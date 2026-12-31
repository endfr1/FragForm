'use strict';
const $=id=>document.getElementById(id);
let en=false,page=0,detailRequest=0;
try{en=localStorage.getItem('fragform.language')==='en'}catch{}
const tr=(ru,english)=>en?english:ru;
const pageSize=12;
function translate(){
 document.documentElement.lang=tr('ru','en');
 document.title='FragForm · '+tr('Статистика CS2','CS2 statistics');
 for(const el of document.querySelectorAll('[data-en]')){
   el.dataset.ru??=el.textContent;
   el.textContent=tr(el.dataset.ru,el.dataset.en);
 }
 const lang=$('lang');lang.textContent=tr('EN','RU');lang.lang=tr('en','ru');
 lang.setAttribute('aria-label',tr('Switch to English','На русском'));
 const input=document.querySelector('form input');
 input.placeholder=tr('SteamID64 или ссылка на профиль','SteamID64 or profile URL');
 input.setAttribute('aria-label',input.placeholder);
 for(const [id,ru,english] of [['map','Карта','Map'],['period','Период','Period'],['mode','Режим','Mode'],['close','Закрыть','Close']])$(id).setAttribute('aria-label',tr(ru,english));
}
function message(s){
 if(!en||!s||!/[а-яё]/i.test(s))return s;
 if(s.includes('Ключ не подключён'))return 'API key not connected';
 if(s.includes('Лимит'))return 'Rate limit reached. Try again later.';
 if(s.includes('архив'))return 'Source unavailable. Showing saved games.';
 if(s.includes('код')&&s.includes('Valve'))return 'Check your Valve match history code.';
 return 'Check your profile, connection and access settings.';
}
translate();
const dash='—';
const number=n=>n==null?dash:n.toLocaleString(tr('ru-RU','en-GB'));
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
 const cells=[['K/D',kd(x)],[tr('Убийства / смерти','Kills / deaths'),number(x.kills)+' / '+number(x.deaths)],
 [tr('В голову','Headshots'),headshots(items)],[tr('Победы','Win rate'),wins(items)],
 [tr('Урон за раунд','Damage / round'),damage(items)]];
 $('metrics').replaceChildren(...cells.map(([label,value])=>{
 const m=node('div',label,'metric');m.append(node('b',value));return m;
 }));
}
function chart(items){
 // With long histories, show a moving average and preserve single games in the list.
 const span=Math.max(1,Math.ceil(items.length/64));
 const points=items.map((m,i)=>span===1?m:overall(items.slice(Math.max(0,i+1-span),i+1)));
 const scores=points.map(index),max=Math.max(140,...scores);
 const plot=$('plot'),start=node('div',tr('Индекс по матчам','Match index'));
 const current=node('span','');
 if(span>1)start.textContent=tr('Скользящий индекс · ','Rolling index · ')+span+tr(' игр',' games');
 start.append(current);
 const title=tr('Пик ','Peak ')+number(scores.every(s=>s===null)?null:Math.max(...scores));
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
 const gradient=shape('linearGradient',{id:'fill',x1:'0%',y1:'0%',x2:'0%',y2:'100%'});
 for(const [offset,opacity] of [['0%',.28],['55%',.09],['100%',0]]){
   const stop=document.createElementNS(svg.namespaceURI,'stop');
   stop.setAttribute('offset',offset);stop.setAttribute('stop-color','#c5fa5c');stop.setAttribute('stop-opacity',opacity);gradient.append(stop);
 }
 const dots=[];
 let section=[];
 function drawSection(){
   if(section.length>1){
     const line='M'+section.join(' L');
     shape('path',{d:line+' V154 H'+section[0].split(' ')[0]+' Z',fill:'url(#fill)'});
     shape('path',{d:line,stroke:'#c5fa5c','stroke-width':2.4,'stroke-linecap':'round','stroke-linejoin':'round',fill:'none'});
   }
   section=[];
 }
 scores.forEach((val,i)=>{
 if(val==null){drawSection();return}
 const x=scores.length===1?310:7+606*i/(scores.length-1),y=154-val/max*138;
 section.push(x+' '+y);
 dots[i]={x,y};
 });
 drawSection();
 if(scores.length<=60)dots.forEach(({x,y},i)=>{
 const dot=shape('circle',{cx:x,cy:y,r:4,fill:'#c5fa5c',stroke:'#141c1c','stroke-width':2});
 const tip=document.createElementNS(svg.namespaceURI,'title');tip.textContent=items[i].date+' · '+items[i].map+' · '+scores[i];dot.append(tip);
 });
 const marker=shape('circle',{r:0,fill:'#c5fa5c',stroke:'#141c1c','stroke-width':2});
 function focus(i){
   marker.setAttribute('r',dots[i]?7:0);
   if(dots[i]){marker.setAttribute('cx',dots[i].x);marker.setAttribute('cy',dots[i].y)}
   current.textContent=items[i]?items[i].map+' · '+items[i].date+' · '+number(scores[i]):title;
 }
 svg.onpointermove=svg.onpointerdown=e=>{
   const rect=svg.getBoundingClientRect();
   const portion=Math.min(1,Math.max(0,((e.clientX-rect.left)/rect.width*620-7)/606));
   focus(Math.round(portion*(items.length-1)));
 };
 svg.onpointerleave=()=>focus(-1);
 const strip=node('div','','strip');
 for(const m of items.slice(-20)){
   const pip=node('i',m.result,m.result==='W'?'won':m.result==='L'?'lost':'draw');
   pip.title=m.date+' · '+m.map+' · '+m.result;strip.append(pip);
 }
 strip.setAttribute('aria-label',tr('Последние исходы','Recent results'));
 plot.replaceChildren(start,svg,dates,strip);
}
function render(keepPage=false){
 if(keepPage!==true)page=0;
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
 group([tr('Карта','Map'),tr('Игры','Games'),tr('Победы','Win rate'),'K/D','ADR']);
 $('mapCount').textContent=tr('Карт · ','Maps · ')+groups.size;
 const mapKey=name=>String(name).trim().toLowerCase().replace(/^(de|cs)_/,'').replace(/[\s_-]/g,'').replace(/^dustii$/,'dust2');
 const ranked=$('live').hidden?[]:active?.feeds.leetify?.ranks?.competitive;
 const ranksByMap=new Map((Array.isArray(ranked)?ranked:[]).filter(entry=>entry?.map_name&&entry.rank>0).map(entry=>[mapKey(entry.map_name),entry.rank]));
 for(const matches of [...groups.values()].sort((a,b)=>b.length-a.length)){
 const x=overall(matches);
 group([matches[0].map,matches.length,wins(matches),kd(x),damage(matches)]);
 const rank=ranksByMap.get(mapKey(matches[0].map));
 if(rank){
   const tag=node('small',tr('Ранг ','Rank ')+number(rank),'mapRank');
   tag.title=tr('Текущий ранг Competitive по данным Leetify','Current Competitive rank from Leetify');
   summary.lastElementChild.firstElementChild.append(tag);
 }
 const cell=summary.lastElementChild.children[2],rate=parseInt(wins(matches));
 if(Number.isFinite(rate)){const bar=document.createElement('progress');bar.max=100;bar.value=rate;bar.setAttribute('aria-label',tr('Доля побед','Win rate'));cell.append(bar)}
 }
 const a=index(overall(items.slice(-5))),b=index(overall(items.slice(-10,-5)));
 $('change').textContent=n>=10&&a!=null&&b!=null?((a>b?'+':'')+(a-b)+tr(' очк. за последние 5 игр',' pts over last 5 games')):tr('Для сравнения нужно 10 матчей','Play 10 matches to compare');
 $('caption').textContent=tr('Матчи','Matches');
 const list=$('list');list.replaceChildren();
 const pages=Math.ceil(n/pageSize);
 page=Math.min(page,Math.max(0,pages-1));
 const pager=$('pages');pager.replaceChildren();
 function turn(delta,label){
   const btn=node('button',delta>0?'→':'←');btn.setAttribute('aria-label',label);
   btn.disabled=page+delta<0||page+delta>=pages;
   btn.onclick=()=>{
     page+=delta;
     render(true);
     $('matches').scrollIntoView({block:'start'});
     const target=delta>0?pager.lastElementChild:pager.firstElementChild;
     (target.disabled?list.querySelector('button'):target).focus({preventScroll:true});
   };return btn;
 }
 if(pages>1)pager.append(turn(-1,tr('Назад','Previous page')),node('span',(page+1)+' / '+pages),turn(1,tr('Далее','Next page')));
 function line(cols,cls,m){
   const item=node(m?'button':'div','','item');
   cols.forEach((v,i)=>item.append(node('span',v,i===0?cls:'')));
   if(m){
     item.onclick=()=>openMatch(m);
     item.setAttribute('aria-haspopup','dialog');
     item.append(node('span','›','go'));
   }
   list.append(item);
 }
 line([tr('Исход','Result'),tr('Карта / режим','Map / mode'),tr('Дата UTC','Date UTC'),tr('У / С / П','K / D / A'),'HS%',tr('Индекс','Index')]);
 for(const m of items.slice().reverse().slice(page*pageSize,(page+1)*pageSize)){
   line([result(m),m.map+(m.mode?' · '+m.mode:'')+(m.mapRank?tr(' · ранг ',' · rank ')+m.mapRank:'')+(m.rating?' · '+m.rating:''),m.date+(m.dateSource==='file'?'*':''),m.kills+' / '+m.deaths+' / '+number(m.assists),m.hsPercent!=null?m.hsPercent+'%':pct(m.hs,m.kills),number(index(m))],m.result==='W'?'win':m.result==='L'?'loss':'',m);
 }
}
function result(m){
 return ({W:tr('Победа','Win'),L:tr('Поражение','Loss'),D:tr('Ничья','Draw')}[m.result]||dash)+(m.score?' '+m.score:'');
}
function parseCSV(text){
 const [head,...lines]=text.trim().split(/\r?\n/);
 if(head!=='date,map,kills,deaths,hs,rounds,damage,result'||!lines.length||lines.length>500)
 throw Error(tr('Нужно от 1 до 500 матчей с заголовком из образца CSV.','Use the sample CSV header and 1 to 500 matches.'));
 return lines.map((line,i)=>{
 const parts=line.split(','),[date,map,k,d,h,r,damage,result]=parts;
 if(parts.length!==8||!/^\d{4}-\d\d-\d\d$/.test(date)||isNaN(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
 !map.trim()||map.length>40||![k,d,h,r,damage].every(v=>/^\d{1,6}$/.test(v))||+r<1||+h>+k||!['W','L','D'].includes(result))
 throw Error(tr('Проверьте строку ','Check row ')+(i+2)+tr(' по образцу CSV.',' against the sample CSV.'));
 return {date,map,kills:+k,deaths:+d,hs:+h,rounds:+r,damage:+damage,result};
 }).sort((a,b)=>a.date.localeCompare(b.date));
}
function reset(){
 $('notice').textContent='';$('fetch').textContent=tr('Синхронизировать','Sync matches');return ++request;
}
function show(matches,label,live=false){
 $('live').hidden=!live;
 for(const id of ['board','metrics','caption','weapons'])$(id).hidden=false;
 
 reset();rows=matches;source=label;$('period').value='0';
 $('map').replaceChildren(new Option(tr('Все карты','All maps'),''));
 $('mode').replaceChildren(new Option(tr('Все режимы','All modes'),''));
 for(const mode of new Set(matches.map(m=>m.mode).filter(Boolean)))$('mode').add(new Option(mode,mode));
 populateMaps();
 render();
}
function populateMaps(){
 $('map').replaceChildren(new Option(tr('Все карты','All maps'),''));
 const maps=new Map(rows.filter(m=>!$('mode').value||m.mode===$('mode').value).map(m=>[m.map.trim().toLowerCase(),m.map.trim()]));
 for(const [key,label] of maps)$('map').add(new Option(label,key));
}
$('mode').onchange=()=>{populateMaps();render()};
$('period').onchange=render;
$('map').onchange=render;
$('demo').onclick=()=>show(example,tr('Демо · Матчи','Demo · Matches'));
$('file').onclick=()=>$('csv').click();
$('csv').onchange=async()=>{
 const file=$('csv').files[0];if(!file)return;
 $('csv').value='';const token=reset();
 try{
 if(file.size>200000)throw Error(tr('Файл больше 200 КБ.','File exceeds 200 KB.'));
 const values=parseCSV(await file.text());if(token===request)show(values,tr('CSV · Матчи','CSV · Matches'));
 }catch(e){if(token===request)$('notice').textContent=e.message}
};
let selected='steam',active=null;
const names={steam:'Steam',demos:'Демозаписи',faceit:'FACEIT',leetify:'Leetify'};
function provider(key,keep=false){
 const feed=active.feeds[key];
 const prevPage=page;
 selected=key;
 const prevMap=$('map').value,prevPeriod=$('period').value,prevMode=$('mode').value;
 for(const btn of $('providers').children)btn.setAttribute('aria-pressed',String(btn.dataset.key===key));
 $('linked').hidden=key!=='leetify'||!feed.profile_url;
 $('csProfile').href='https://csstats.gg/player/'+active.id;
 $('leetProfile').href='https://leetify.com/public/profile/'+active.id;
 const ranks=$('ranks');ranks.replaceChildren();
 const face=active.feeds.faceit,leet=active.feeds.leetify,dm=active.feeds.demos;
 const premier=leet.ranks?.premier||leet.rating;
 const indicators=[['FACEIT Elo',number(face.rating)],[tr('Уровень FACEIT','FACEIT level'),number(face.level)]];
 if(leet.ranks||leet.profile_url||premier){
   indicators.push(['Premier · Leetify',premier?number(premier):tr('нет данных','unavailable')]);
   if(leet.ranks)indicators.push([tr('Ранг Wingman','Wingman rank'),number(leet.ranks.wingman||null)]);
 }
 if(!premier&&(dm.rating||(!leet.ranks&&!leet.profile_url)))indicators.push([tr('Premier · последняя демо','Premier · latest demo'),number(dm.rating)]);
 const note=active.premierNote;
 if(note)indicators.push([tr('Пик Premier','Premier peak')+' · S'+note.season+' · CSStats · '+note.asOf,number(note.best)]);
 for(const [title,value] of indicators){
   const part=node('span',title+' ');part.append(node('b',value));ranks.append(part)
 }
 if(leet.ranks||premier)$('linked').hidden=false;
 if(!feed.rows.length){
    for(const id of ['board','metrics','maps','caption','map','period','mode','weapons'])$(id).hidden=true;
    $('source').textContent=names[key]+tr(' · Нет матчей',' · No matches');
    $('pages').replaceChildren();$('list').replaceChildren(node('p',message(feed.status||feed.warning)||({
      demos:tr('Загрузите повтор в CS2, затем нажмите «Синхронизировать».','Download a replay in CS2, then sync matches.'),
      steam:tr('Для импорта из истории Steam подключите расширение FragForm в Chrome.','Connect the FragForm Chrome extension to load Steam history.')
    }[key]||tr('Нет доступных матчей CS2.','No CS2 matches available.'))));
    return;
 }
 show(feed.rows,names[key],true);
 if(keep){
   if([...$('mode').options].some(o=>o.value===prevMode))$('mode').value=prevMode;
   populateMaps();
   $('period').value=prevPeriod;
   if([...$('map').options].some(o=>o.value===prevMap))$('map').value=prevMap;
   page=prevPage;render(true);
 }
}
function populate(data,keep){
 const pool=['steam','faceit'].flatMap(k=>data.feeds[k].rows);
 if(pool.length&&data.feeds.faceit.rows.length&&data.feeds.steam.rows.length){
   names.combined='Steam + FACEIT';
   data.feeds={combined:{name:names.combined,rows:pool.sort((a,b)=>a.timestamp-b.timestamp)},...data.feeds};
 }
 active=data;
 names.demos=tr('Демозаписи','Demos');
 window.dispatchEvent(new CustomEvent('fragform-data',{detail:data}));
 $('valve').textContent=data.valve?.state && data.valve.state!=='off'
   ? 'Valve · '+(en?(data.valve.state==='ready'?'Match tracking active. Scores come from Steam and demos.':message(data.valve.message)):data.valve.message+' Счёт и статистика берутся из таблиц Steam и повторов.') : '';
 document.querySelector('form input').value=data.id;
 $('live').hidden=false;
 $('feedInfo').replaceChildren();$('providers').replaceChildren();
 for(const [key,feed] of Object.entries(data.feeds)){
   const button=node('button',names[key]+' · '+feed.rows.length);
   button.dataset.key=key;
   button.onclick=()=>provider(key);
   $('providers').append(button);
   $('feedInfo').append(node('p',names[key]+' · '+(message(feed.warning||feed.status)||(tr('Матчей: ','Matches · ')+feed.rows.length))));
 }
 $('syncTime').textContent=tr('Проверено в ','Checked at ')+new Date().toLocaleTimeString(tr('ru-RU','en-GB'),{hour:'2-digit',minute:'2-digit'});
 provider(keep&&data.feeds[selected]?selected:Object.keys(data.feeds).find(k=>data.feeds[k].rows.length)||'steam',keep);
}
async function refresh(profile,keep=false){
 const token=reset();$('fetch').textContent=tr('Запрос…','Syncing…');
 try{
 const r=await fetch('/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile})});
 const data=await r.json();if(token!==request)return;
 if(!r.ok){$('notice').textContent=message(data.error)||tr('Проверьте ссылку и повторите запрос.','Check the profile URL and try again.');return}
 populate(data,keep&&active?.id===data.id);
 }catch{if(token===request)$('notice').textContent=tr('Не удалось связаться с FragForm. Оставьте окно приложения открытым.','Cannot reach FragForm. Keep the desktop app open.')}
 finally{if(token===request)$('fetch').textContent=tr('Синхронизировать','Sync matches')}
}
document.querySelector('form').onsubmit=e=>{
 e.preventDefault();refresh(e.target.querySelector('input').value,true);
};
setInterval(()=>{if(active&&!$('live').hidden&&document.querySelector('form input').value===active.id)refresh(active.id,true)},125000);
window.addEventListener('fragform-ready',()=>{if(active&&!$('live').hidden)refresh(active.id,true)});
for(const id of ['board','maps','metrics','weapons'])$(id).hidden=true;
fetch('/profile').then(r=>r.json()).then(p=>{
 if(request)return;
 if(p.id){document.querySelector('form input').value=p.id;refresh(p.id)}
 else $('demo').click();
}).catch(()=>{if(!request)$('demo').click()});


$('lang').onclick=()=>{
 en=!en;
 try{localStorage.setItem('fragform.language',en?'en':'ru')}catch{}
 translate();$('notice').textContent='';
 if(active&&!$('live').hidden)populate(active,true);
 else if(rows.length){
   source=source.startsWith('CSV')?tr('CSV · Матчи','CSV · Matches'):tr('Демо · Матчи','Demo · Matches');
   $('map').options[0].text=tr('Все карты','All maps');
   $('mode').options[0].text=tr('Все режимы','All modes');
   render(true);
 }
};
$('close').onclick=()=>$('detail').close();
$('detail').onclose=()=>{detailRequest++};
async function openMatch(m){
 const token=++detailRequest;
 const teams=$('teams');
 $('gameTitle').textContent=m.map+' · '+result(m);
 $('gameMeta').textContent=[m.date,m.mode,m.mapRank?tr('Ранг карты ','Map rank ')+m.mapRank:null,m.rating?'Premier '+m.rating:null].filter(Boolean).join('   /   ');
 $('personal').replaceChildren();
 for(const [label,value] of [[tr('У / С / П','K / D / A'),[m.kills,m.deaths,m.assists].map(number).join(' / ')],['K/D',kd(m)],['HS%',headshots([m])],['ADR',damage([m])],[tr('Индекс','Index'),number(index(m))]]){
   const stat=node('div',label);stat.append(node('b',value));$('personal').append(stat);
 }
 teams.replaceChildren(node('p',tr('Загружаем составы…','Loading players…')));
 $('detail').showModal();$('detail').scrollTop=0;
 const unavailable=tr('Источник не передал составы команд. Показаны ваши результаты.','This source has no team data for this match. Your stats are shown above.');
 if(!m.id||!m.origin){teams.textContent=unavailable;return}
 try{
   const response=await fetch('/match',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:m.id,origin:m.origin,map:m.map})});
   if(!response.ok)throw Error();
   const data=await response.json();
   if(token!==detailRequest)return;
   teams.replaceChildren();
   if(!data.players?.length)teams.append(node('p',unavailable));
   const groups=new Map();
   for(const p of data.players||[]){
     const key=p.team??dash;
     if(!groups.has(key))groups.set(key,[]);
     groups.get(key).push(p);
   }
   for(const [team,players] of groups){
     const title=/^\d+$/.test(String(team))?tr('Команда ','Team ')+team:String(team);
     const table=node('table','');
     table.append(node('caption',title));
     const head=table.createTHead().insertRow();
     for(const label of [tr('Игрок','Player'),tr('У / С / П','K / D / A'),'K/D','ADR','HS%',tr('Рейтинг','Rating')])head.append(node('th',label));
     const body=table.createTBody();
     for(const p of players){
       const row=body.insertRow();
       const rating=p.rating==null?dash:number(p.rating);
       for(const v of [p.name||dash,[p.kills,p.deaths,p.assists].map(number).join(' / '),p.kills!=null?kd(p):dash,p.adr==null?dash:number(Math.round(p.adr)),p.hsPercent==null?dash:number(Math.round(p.hsPercent))+'%',rating])row.append(node('td',v));
       if(p.ratingLabel&&p.rating!=null)row.lastElementChild.append(node('small',String(p.ratingLabel)));
     }
     teams.append(table);
   }
   if(groups.size)teams.append(node('p',tr('Прочерк означает, что данных нет. Текущий Elo может отличаться от рейтинга на день игры.','A dash marks missing data. Current Elo may differ from the rating on match day.')));
   if(data.url&&/^https:\/\/(?:www\.)?(?:faceit\.com|leetify\.com|csstats\.gg|steamcommunity\.com)\//i.test(data.url)){
     const a=node('a',tr('Открыть матч ↗','Open match ↗'));a.href=data.url;a.target='_blank';a.rel='noopener noreferrer';teams.append(a);
   }
 }catch{
   if(token!==detailRequest)return;
   teams.replaceChildren(node('p',tr('Не удалось загрузить составы.','Could not load team stats.')));
   const retry=node('button',tr('Повторить','Retry'));retry.onclick=()=>openMatch(m);teams.append(retry);
 }
}

