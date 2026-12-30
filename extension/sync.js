importScripts('parse.js');
const alarm='fragform';
let busy=false;
async function local(tabId,func,args=[]){
 const [r]=await chrome.scripting.executeScript({target:{tabId},func,args});
 return r.result;
}
async function update({tabId,base,user},manual){
 if(busy)return;
 busy=true;
 const badge=text=>chrome.action.setBadgeText({tabId,text}).catch(()=>{});
 try{
   const valid=await local(tabId,async(base,user)=>location.origin===base&&
      document.title.startsWith('FragForm')&&(await (await fetch('/profile')).json()).id===user,[base,user]);
   if(!valid){await chrome.alarms.clear(alarm);return}
   await badge('…');
   let total=0, failed=false;
   for(const [tab,mode] of [['matchhistorypremier','Premier'],['matchhistorycompetitivepermap','Competitive'],['matchhistorywingman','Wingman']]){
     const page=await chrome.tabs.create({active:false,url:'https://steamcommunity.com/my/gcpd/730/?tab='+tab+'&l=english'});
     try{
       for(let j=0;j<30;j++){
         await new Promise(ok=>setTimeout(ok,500));
         if((await chrome.tabs.get(page.id)).status==='complete')break;
       }
       const key=user+':'+mode;
       const known=manual?null:(await chrome.storage.session.get(key))[key];
       const seen=new Set();
       let newest=known||'';
       for(let part=0;part<30;part++){
         const batch=await local(page.id,collect,[mode,10,known]);
         const fresh=batch.entries.filter(row=>!seen.has(row[0]));
         for(let i=0;i<fresh.length;i+=500){
           const entries=fresh.slice(i,i+500);
           const ok=await local(tabId,async(base,user,owner,entries)=>{
             if(location.origin!==base||!document.title.startsWith('FragForm'))return false;
             const r=await fetch('/history',{method:'POST',headers:{'Content-Type':'application/json'},
                 body:JSON.stringify({profile:user,owner,entries})});
             return r.ok;
           },[base,user,batch.profile,entries]);
           if(!ok)throw Error('History rejected');
           for(const [stamp] of entries){
             seen.add(stamp);
             if(stamp>newest)newest=stamp;
           }
           total+=entries.length;
         }
         await badge(String(total));
         if(batch.complete){
           if(newest)await chrome.storage.session.set({[key]:newest});
           break;
         }
         if(batch.stalled||part===29){failed=true;break}
       }
     }catch{failed=true}finally{
       const current=await chrome.tabs.get(page.id).catch(()=>null);
       if(current&&!current.active&&current.url?.includes('/gcpd/730'))await chrome.tabs.remove(page.id);
     }
   }
   if(total)await local(tabId,base=>{if(location.origin===base)window.dispatchEvent(new Event('fragform-ready'))},[base]);
   await badge(failed?'!':String(total));
 }catch{await badge('!')}
 finally{busy=false}
}
chrome.action.onClicked.addListener(async tab=>{
 if(!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(tab.url)||!tab.title.startsWith('FragForm'))return;
 const user=await local(tab.id,async()=> (await (await fetch('/profile')).json()).id);
 if(!user){await chrome.action.setBadgeText({tabId:tab.id,text:'ID'});return}
 const active={tabId:tab.id,base:new URL(tab.url).origin,user};
 await chrome.storage.session.set({active});
 await chrome.alarms.create(alarm,{periodInMinutes:60});
 await update(active,true);
});
chrome.alarms.onAlarm.addListener(async a=>{
 if(a.name===alarm){
   const {active}=await chrome.storage.session.get('active');
   if(active)await update(active,false);
 }
});
chrome.tabs.onRemoved.addListener(async id=>{
 const {active}=await chrome.storage.session.get('active');
 if(active?.tabId===id){await chrome.alarms.clear(alarm);await chrome.storage.session.remove('active')}
});
