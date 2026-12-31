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
 if(process.env.UPDATE_PREVIEW&&width===1200)await p.screenshot({path:"preview.png"});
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
 {id:'abc',origin:'faceit',date:'2025-11-04',mode:'FACEIT',map:'Mirage',kills:21,deaths:14,assists:7,result:'L',rounds:22,adr:79}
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
 await p.route('**/match',r=>{
   assert.deepEqual(r.request().postDataJSON(),{id:'abc',origin:'faceit',map:'Mirage'});
   return r.fulfill({json:{players:Array.from({length:10},(_,i)=>({
     name:'Player_name_long_'+i,team:i<5?1:2,kills:22,deaths:10,assists:3,adr:95,hsPercent:50,rating:1200,ratingLabel:'Current Elo'
   })),url:'https://www.faceit.com/en/cs2/room/abc'}});
 });
 await p.click('#lang');
 assert.equal(await p.locator('html').getAttribute('lang'),'en');
 assert.equal(await p.locator('#map').inputValue(),'mirage');
 assert.equal(await p.locator('#mode').inputValue(),'FACEIT');
 assert.equal(await p.locator('#csProfile').getAttribute('href'),'https://csstats.gg/player/76561198000000000');
 await p.locator('#list button').first().click();
 await p.locator('#teams table').first().waitFor();
 assert.equal(await p.locator('#teams tbody tr').count(),10);
 assert.equal(await p.locator('#teams table').count(),2);
 assert((await p.locator('#teams').innerText()).includes('Current Elo'));
 assert(await p.evaluate(()=>document.getElementById('detail').scrollWidth<=document.getElementById('detail').clientWidth));
 await p.keyboard.press('Escape');
 await p.click('#lang');
 assert.equal(await p.locator('html').getAttribute('lang'),'ru');
 await p.locator('[data-key=steam]').click();
 assert.equal(await p.locator('#rating').textContent(),'50');
 assert.equal(await p.locator('#metrics b').last().innerText(),'—');
 assert((await p.locator('#ranks').innerText()).includes('500'));
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.locator('[data-key=demos]').click();assert(!await p.locator('#board').isVisible());
 await p.locator('[data-key=steam]').click();assert(await p.locator('#board').isVisible());
  await p.click('#demo');assert.equal(await p.locator('#list .item').count(),13);
 await p.locator('#list button').first().click();
 assert((await p.locator('#teams').textContent()).includes('составы команд'));
 await p.click('#close');
 const csv=['date,map,kills,deaths,hs,rounds,damage,result',...Array.from({length:26},(_,i)=>'2026-03-'+String(i+1).padStart(2,'0')+',Nuke,12,14,3,21,1700,L')].join('\n');
 await p.setInputFiles('#csv',{name:'test.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
 await p.locator('#pages button').last().click();
 await p.locator('#pages button').last().click();
 assert.equal(await p.locator('#list button').count(),2);
 assert((await p.locator('#list button').last().textContent()).includes('2026-03-01'));
 await p.click('#lang');
 assert.equal(await p.locator('#list button').count(),2);
 await p.reload();
 await p.locator('#plot svg').waitFor();
 assert.equal(await p.locator('h1').textContent(),'Player form');
 assert(!/[а-яё]/i.test(await p.locator('body').innerText()));
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);console.log(width,'OK');
 }
 }finally{if(b)await b.close();proc.kill()}})();

