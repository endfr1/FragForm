// Only capture scoreboards containing the signed-in player. Keep profile URLs out of the roster.
async function collect(mode, pages, known=''){
 const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
 const main=location.pathname.match(/^\/(id|profiles)\/([^/]+)\/gcpd\/730\/?$/);
 if(location.origin!=='https://steamcommunity.com'||!main)throw Error('Open Steam');
 const profile='/'+main[1]+'/'+main[2];
 const path=a=>new URL(a.href).pathname.replace(/\/$/,'');
 const result=new Map();
 let complete=false, stalled=false;
 function scan(links){
  for(const link of links){
   if(!link.isConnected)continue;
   if(path(link)!==profile)continue;
   const row=link.closest('tr');
   const table=row.closest('table');
   if(!table||row.cells.length<7)continue;
   const scoreRow=[...table.rows].find(r=>/^\s*\d+\s*:\s*\d+\s*$/.test(r.innerText));
   if(!scoreRow)continue;
   const wrapper=table.parentElement.closest('tr');
   if(!wrapper)continue;
   const meta=wrapper.cells[0].innerText.trim().split(/\n+/).map(s=>s.trim());
   const stamp=meta.findIndex(t=>/20\d\d-\d\d-\d\d \d\d:\d\d:\d\d GMT/.test(t));
   if(stamp<1)continue;
   const date=meta[stamp].match(/20\d\d-\d\d-\d\d \d\d:\d\d:\d\d/)[0];
   if(date<'2023-09-28'){complete=true;continue}
   const map=meta[stamp-1].replace(/^(Premier|Ranked Competitive|Competitive|Wingman)\s*[:·-]?\s*/i,'').trim();
   const hdr=[...table.rows].map(r=>[...r.cells].map(c=>c.innerText.trim())).find(v=>v.includes('K')&&v.includes('A')&&v.includes('D'));
   function readStats(r){
    if(r.cells.length<7)return null;
    const cols=[...r.cells].map(c=>c.innerText.trim());
    const nums=hdr?['K','A','D'].map(k=>cols[hdr.indexOf(k)+cols.length-hdr.length]):cols.slice(-6,-3);
    if(nums.length!==3||nums.some(n=>!/^\d{1,3}$/.test(n)))return null;
    const h=cols.find(c=>/^(?:100|\d{1,2})%$/.test(c));
    return [...nums.map(Number),h?parseInt(h,10):null];
   }
   const own=readStats(row);
   if(!map||!own)continue;
   const score=scoreRow.innerText.trim().split(/\s*:\s*/).map(Number);
   if(row.rowIndex>scoreRow.rowIndex)score.reverse();
   const entry=[date,mode,map,...own,...score];
   const players=[];
   for(const r of table.rows){
    const stats=r===row?own:readStats(r);
    if(!stats)continue;
    const [kills,assists,deaths,hsPercent]=stats;
    const label=[...r.querySelectorAll('a[href]')].find(a=>a.innerText.trim()&&/^\/(?:profiles|id)\//.test(path(a)));
    const raw=label?.innerText||r.cells[0].innerText;
    const name=Array.from(raw.replace(/https?:\/\/\S+|\b\d{17}\b|STEAM_\d+:\d+:\d+|\[U:\d+:\d+\]/gi,'').replace(/\s+/g,' ').trim()).slice(0,64).join('')||'—';
    players.push({name,team:r.rowIndex<scoreRow.rowIndex?1:2,kills,assists,deaths,adr:null,hsPercent,rating:null,ratingLabel:null});
   }
   if(players.length)entry.push(players);
   result.set(date,entry);
   if(date===known)complete=true;
  }
 }
 scan(document.querySelectorAll('tr a[href]'));
 const button=()=>document.getElementById('load_more_clickable');
 const ready=()=>button()?.getClientRects().length&&!button().disabled;
 const links=new Set(), dates=new Set();
 // Steam appends scoreboards or just a date marker for an empty period.
 // Process changed rows only, even when several hundred matches are loaded.
 const observer=new MutationObserver(records=>{
  for(const record of records){
   for(const node of record.type==='characterData'?[record.target]:record.addedNodes){
    if(node.nodeType===1){
     if(node.matches('tr a[href]'))links.add(node);
     for(const a of node.querySelectorAll('tr a[href]'))links.add(a);
    }
    for(const day of node.textContent.match(/20\d\d-\d\d-\d\d/g)||[])dates.add(day);
   }
   const row=record.target.closest?.('tr')||record.target.parentElement?.closest('tr');
   if(row)for(const a of row.querySelectorAll('a[href]'))links.add(a);
  }
 });
 observer.observe(document.body,{childList:true,subtree:true,characterData:true});
 try{
  let unchanged=0;
  for(let i=0;i<pages&&!complete;i++){
   if(!ready()){
    for(let j=0;j<6&&!ready();j++)await sleep(500);
    scan(links);
    links.clear();
    if(complete)break;
    if(!ready()){complete=result.size>0&&!button()?.disabled;stalled=!complete;break}
   }
   const before=result.size, days=dates.size;
   button().click();
   for(let j=0;j<20;j++){
    await sleep(500);
    if(ready()&&(links.size||dates.size>days))break;
    if(!button()&&j>=3&&(links.size||dates.size>days))break;
   }
   scan(links);
   links.clear();
   if(!ready()){
    complete=complete||(!button()?.disabled&&result.size>0&&(result.size>before||dates.size>days||!button()));
    stalled=!complete;
    break;
   }
   if(result.size>before||dates.size>days)unchanged=0;
   else if(++unchanged>=2||i===pages-1){stalled=!complete;break}
  }
 }finally{observer.disconnect()}
 return {entries:[...result.values()],profile:location.origin+profile,complete,stalled};
}
