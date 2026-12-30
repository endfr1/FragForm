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
 assert.deepEqual(data.entries,[['2025-11-20 20:21:01','Premier','Ancient',13,3,10,46,13,9]]);
 console.log('Player identity, scoreboard orientation and stats OK');
 }finally{await b.close()}
})();
