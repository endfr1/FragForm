if(location.pathname==='/'&&document.title.startsWith('FragForm')){
 chrome.runtime.sendMessage('fragform-open').catch(()=>{});
}
