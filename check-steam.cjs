const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{
 const p=await b.newPage();
 await p.route('https://steamcommunity.com/**',r=>r.fulfill({contentType:'text/html',body:`
 <table><tr><td>Premier Ancient<br>2025-11-20 20:21:01 GMT<br>Ranked: Yes</td>
 <td><table><tr><th>Player Name</th><th>Ping</th><th>K</th><th>A</th><th>D</th><th>★</th><th>HSP</th><th>Score</th></tr>
 <tr><td><a href="/id/example2">Example</a></td><td>45</td><td>19</td><td>7</td><td>2</td><td>★</td><td>50%</td><td>32</td></tr>
 <tr><td colspan="8">9 : 13</td></tr>
 <tr><td><a href="/id/example">Example</a></td><td>12</td><td>13</td><td>3</td><td>10</td><td>★</td><td>46%</td><td>29</td></tr></table></td></tr></table>`}));
 await p.goto('https://steamcommunity.com/id/example/gcpd/730?tab=matchhistorypremier');
 await p.addScriptTag({path:'extension/parse.js'});
 const data=await p.evaluate(()=>collect('Premier',0));
 assert.deepEqual(data.entries,[['2025-11-20 20:21:01','Premier','Ancient',13,3,10,46,13,9,[
  {name:'Example',team:1,kills:19,assists:7,deaths:2,adr:null,hsPercent:50,rating:null,ratingLabel:null},
  {name:'Example',team:2,kills:13,assists:3,deaths:10,adr:null,hsPercent:46,rating:null,ratingLabel:null}
 ]]]);
 console.log('Player identity, scoreboard orientation and stats OK');
 const sample=await p.evaluate(()=>document.querySelector('table').outerHTML);
 const roster=await p.evaluate(async()=>{
   const board=document.querySelector('table table');
   for(const i of [3,1]){
    const base=board.rows[i];
    for(let n=0;n<4;n++){
     const extra=base.cloneNode(true);
     const a=extra.querySelector('a');
     a.href='/profiles/76561199000000000';
     a.textContent=n===0?'76561199000000000':'Player '+n;
     extra.cells[6].innerText='—';
     base.after(extra);
    }
   }
   const result=await collect('Competitive',0);
   board.querySelector('a[href="/id/example"]').remove();
   return [result.entries[0][9],(await collect('Competitive',0)).entries.length];
 });
 assert.equal(roster[0].length,10);
 assert.deepEqual(roster[0].map(p=>p.team),[1,1,1,1,1,2,2,2,2,2]);
 assert.equal(roster[0][1].hsPercent,null);
 assert.doesNotMatch(JSON.stringify(roster[0]),/76561199000000000|\/profiles\/|\/id\//);
 assert.equal(roster[1],0);
 console.log('Full rosters, hidden IDs and identity filtering OK');
 async function run(sequence,pages,known='',initial=''){
  return p.evaluate(async ({sample,sequence,pages,known,initial})=>{
   const timer=window.setTimeout;
   window.setTimeout=(fn,ms)=>timer(fn,ms/100);
   try{
    document.body.innerHTML=initial+'<button id="load_more_clickable">More</button>';
    const btn=document.querySelector('button');
    let clicks=0;
    btn.onclick=()=>{
     const day=sequence[clicks++];
     if(!day)return;
     btn.hidden=true;
     setTimeout(()=>{
      if(day.startsWith('empty'))btn.insertAdjacentHTML('beforebegin','<div>'+day+'</div>');
      else btn.insertAdjacentHTML('beforebegin',sample.replace('2025-11-20',day));
      if(clicks===sequence.length)btn.remove();
      else btn.hidden=false;
     },200);
    };
    const res=await collect('Premier',pages,known);
    return [res.entries.map(m=>m[0].slice(0,10)),clicks,res.complete,res.stalled];
   }finally{window.setTimeout=timer}
  },{sample,sequence,pages,known,initial});
 }
 const series=['empty 2026-02-01','empty 2026-01-01','2025-12-01','2025-11-20','2025-10-01'];
 assert.deepEqual(await run(series,10),[['2025-12-01','2025-11-20','2025-10-01'],5,true,false]);
 assert.deepEqual(await run(series,3),[['2025-12-01'],3,false,false]);
 assert.deepEqual(await run(series,10,data.entries[0][0]),[['2025-12-01','2025-11-20'],4,true,false]);
 assert.deepEqual(await run(series,10,data.entries[0][0],sample),[['2025-11-20'],0,true,false]);
 assert.deepEqual(await run(['2023-09-28','2023-09-27','2023-09-26'],10),[['2023-09-28'],2,true,false]);
 assert.deepEqual(await run([],10),[[],2,false,true]);
 console.log('Empty periods, EOF, page budget, catch-up, cutoff and stalled paging OK');
 }finally{await b.close()}
})();
