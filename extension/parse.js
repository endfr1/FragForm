// Isolated content script. Read only the signed-in player's visible scoreboard row.
async function collect(mode, pages){
 const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
 const main=location.pathname.match(/^\/(id|profiles)\/([^/]+)\/gcpd\/730\/?$/);
 if(location.origin!=='https://steamcommunity.com'||!main)throw Error('Open Steam');
 const profile='/'+main[1]+'/'+main[2];
 const path=a=>new URL(a.href).pathname.replace(/\/$/,'');
 const result=new Map();
 function scan(){
  for(const link of document.querySelectorAll('tr a[href]')){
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
   if(date<'2023-09-28')continue;
   const map=meta[stamp-1].replace(/^(Premier|Ranked Competitive|Competitive|Wingman)\s*[:·-]?\s*/i,'').trim();
   const cols=[...row.cells].map(c=>c.innerText.trim());
   const h=cols.find(c=>/^\d+%$/.test(c));
   const hdr=[...table.rows].map(r=>[...r.cells].map(c=>c.innerText.trim())).find(v=>v.includes('K')&&v.includes('A')&&v.includes('D'));
   const nums=hdr?['K','A','D'].map(k=>cols[hdr.indexOf(k)+cols.length-hdr.length]):cols.slice(-6,-3);
   if(!map||nums.length!==3||nums.some(n=>!/^\d+$/.test(n)))continue;
   const score=scoreRow.innerText.trim().split(/\s*:\s*/).map(Number);
   if(row.rowIndex>scoreRow.rowIndex)score.reverse();
   result.set(date,[date,mode,map,...nums.map(Number),h?parseInt(h):null,...score]);
  }
 }
 scan();
 for(let i=0;i<pages;i++){
  const btn=document.getElementById('load_more_clickable');
  if(!btn||!btn.getClientRects().length)break;
  const before=document.body.innerText;
  btn.click();
  for(let j=0;j<20;j++){
    await sleep(500);
    if(document.body.innerText!==before && document.getElementById('load_more_clickable')?.getClientRects().length)break;
  }
  scan();
  if(document.body.innerText===before)break;
 }
 return {entries:[...result.values()],profile:location.origin+profile};
}
