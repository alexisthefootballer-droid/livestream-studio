self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{});
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(_){}
e.waitUntil((async()=>{const cs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
if(cs.some(c=>c.visibilityState==='visible'))return;
await self.registration.showNotification(d.title||'MingleDeck',{body:d.body||'',tag:d.tag||undefined,data:{route:d.route||''},icon:'/icon-192.png',badge:'/icon-192.png',silent:!!d.silent,vibrate:d.vibrate===false?[]:[120,60,120]});})())});
self.addEventListener('notificationclick',e=>{e.notification.close();const route=(e.notification.data&&e.notification.data.route)||'';
e.waitUntil((async()=>{const cs=await clients.matchAll({type:'window',includeUncontrolled:true});
for(const c of cs){if('focus' in c){await c.focus();if(route)c.postMessage({type:'nav',route});return}}
await clients.openWindow('/'+(route.startsWith('#')?route:''));})())});
