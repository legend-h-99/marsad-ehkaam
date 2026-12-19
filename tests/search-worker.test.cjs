const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const entries = [
 [1,'أَحْمَد الإبراهيمي',0,'الرياض',100,'1448-07-08','1448-08-08',28,1],
 [2,'أحمد المالكي',1,'الطائف',200,'1448-07-08','1448-08-08',28,2],
 ...Array.from({length:15},(_,i)=>[3+i,'محمد المالكي',0,'الرياض',300,'1448-07-08','1448-08-08',28])
];
const manifest = {version:1, file:'ads-0123456789abcdef.json', complete:true, regions:['الرياض','مكة المكرمة'], count:entries.length, generatedAt:new Date().toISOString()};
const messages = [];
const self = {location:{href:'https://example.github.io/project/search-worker.js'},postMessage:m=>messages.push(m)};
const context = vm.createContext({self, URL, Date, fetch:async url=>({ok:true,json:async()=>JSON.parse(JSON.stringify(String(url).endsWith('manifest.json')?manifest:entries))})});
context.importScripts=(name)=>vm.runInContext(fs.readFileSync('public/'+name.split('?')[0],'utf8'),context);
vm.runInContext(fs.readFileSync('public/search-worker.js','utf8'),context);
async function send(data) { await self.onmessage({data}); return JSON.parse(JSON.stringify(messages.pop())); }
(async()=>{
 assert.equal((await send({type:'init'})).type,'ready');
 const filtered=await send({type:'analytics',filters:{type:'2',region:'مكة المكرمة'},id:8});
 assert.equal(filtered.stats.count,1);
 assert.equal(filtered.stats.types[1].totalArea,200);
 assert.equal(filtered.stats.cityRows[0].city,'الطائف');
 let r=await send({type:'search',q:'احمد ابراهيمي',region:'',page:1,id:1});
 assert.deepEqual(r.items.map(a=>a.requestId),[1]);
 r=await send({type:'search',q:'المالكي',region:'مكة المكرمة',page:1,id:2});
 assert.deepEqual(r.items.map(a=>a.requestId),[2]);
 r=await send({type:'search',q:'المالكي',region:'الرياض',page:2,id:3});
 assert.equal(r.total,15);assert.equal(r.items.length,3);assert.equal(r.page,2);
 r=await send({type:'search',q:'غيرموجود',region:'',page:99,id:4});
 assert.equal(r.total,0);assert.equal(r.page,1);assert.equal(r.items.length,0);
 manifest.count=999;
 manifest.file='ads-aaaaaaaaaaaaaaaa.json';
 assert.equal((await send({type:'init'})).type,'error');
 console.log('Worker: Arabic search, region filter, pagination, empty results, incomplete data guard passed');
})().catch(error=>{console.error(error);process.exitCode=1});
