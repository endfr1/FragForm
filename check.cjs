const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const py=process.env.PYTHON||'python';
const proc=require('node:child_process').spawn(py,['-B','app.py'],{stdio:['ignore','pipe','inherit'],env:{...process.env,NO_BROWSER:'1',STEAM_WEB_API_KEY:'',LOCALAPPDATA:''}});
(async()=>{let b;try{
 const url=await new Promise((resolve,reject)=>{proc.stdout.once('data',data=>resolve(data.toString().trim()));proc.once('exit',()=>reject(Error('Server stopped'))) });
 b=await chromium.launch({channel:'chrome'});
 for(const width of [1200,390,320]){
 const p=await b.newPage({viewport:{width,height:630},reducedMotion:width<600?'reduce':'no-preference'});
 p.setDefaultTimeout(4500);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(url);
 await p.locator('svg').waitFor();
 await p.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished)));
 if(width===1200)await p.screenshot({path:"preview.png"});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.selectOption('#period','5');assert.equal(await p.locator('#list .item').count(),6);
 await p.selectOption('#map','mirage');assert.equal(await p.locator('#list .item').count(),4);
 await p.selectOption('#map','');
 await p.setInputFiles('#csv','example.csv');
 await p.waitForFunction(()=>document.querySelector('#source').textContent.includes('CSV'));
 assert.equal(await p.locator('#rating').textContent(),'122');
 assert.equal(await p.locator('#summary .maprow').count(),4);
 assert.equal(await p.locator('#metrics b').first().innerText(),'1.22');
 assert.equal(await p.locator('#summary .maprow').nth(1).locator('span').nth(3).innerText(),'0.89');
 await p.route('**/sync',r=>r.fulfill({json:{id:'76561198000000000',feeds:{
 steam:{rows:[{date:'2025-11-02',mode:'Premier',map:'Dust II',score:'6:13',kills:8,assists:2,deaths:16,result:'L',hsPercent:25}]},
 demos:{rows:[]},faceit:{rating:1500,level:7,rows:[
 {date:'2025-11-03',mode:'FACEIT',map:'Dust II',kills:20,deaths:10,assists:2,result:'W',rounds:19,adr:82},
 {date:'2025-11-04',mode:'FACEIT',map:'Mirage',kills:21,deaths:14,assists:7,result:'L',rounds:22,adr:79}
 ]},leetify:{rows:[]}}}}));
 await p.fill('form input','76561198000000000');await p.click('#fetch');
 await p.locator('#providers button').first().waitFor();
 assert.equal(await p.locator('#list .item').count(),4);
 await p.selectOption('#map','dust ii');
 assert.equal(await p.locator('#summary .maprow').nth(1).locator('span').nth(1).innerText(),'2');
 await p.selectOption('#mode','FACEIT');
 await p.selectOption('#map','mirage');
 assert.equal(await p.locator('#rating').textContent(),'150');
 assert.equal(await p.locator('#metrics b').last().innerText(),'79');
 await p.locator('[data-key=steam]').click();
 assert.equal(await p.locator('#rating').textContent(),'50');
 assert.equal(await p.locator('#metrics b').last().innerText(),'—');
 assert((await p.locator('#ranks').innerText()).includes('500'));
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.locator('[data-key=demos]').click();assert(!await p.locator('#board').isVisible());
 await p.locator('[data-key=steam]').click();assert(await p.locator('#board').isVisible());
  await p.click('#demo');assert.equal(await p.locator('#list .item').count(),13);
 assert.deepEqual(errors,[]);console.log(width,'OK');
 }
 }finally{if(b)await b.close();proc.kill()}})();
