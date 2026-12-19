const assert=require('node:assert/strict');
const {aggregateAds}=require('../public/analytics.js');
const manifest={regions:['الرياض','مكة المكرمة']};
const rows=[
 [1,'اسم متكرر',0,'مدينة مشتركة',100,'1448-06-21'],
 [2,'اسم متكرر',0,'الرياض',500,'1448-07-08'],
 [3,'اسم متكرر',1,'مدينة مشتركة',1000,'1448-07-08'],
 [4,'اسم متكرر',1,'الطائف',5000,'1448-07-08'],
 [5,'اسم آخر',1,'الطائف',0,'1448-07-08'],
 [6,'اسم آخر',1,'الطائف',null,'1448-07-08']
];
let r=aggregateAds(rows,manifest);
assert.equal(r.count,6);assert.equal(r.cityCount,4);assert.equal(r.totalArea,6600);assert.equal(r.averageArea,1650);assert.equal(r.unknownArea,2);
assert.equal(r.regionRows.reduce((sum,row)=>sum+row.count,0),r.count);
assert.equal(r.buckets.reduce((sum,row)=>sum+row.count,0),r.count);
assert.deepEqual(r.buckets.map(row=>row.count),[1,1,1,1,2]);
assert.deepEqual(r.dateRows,[{date:'1448-06-21',count:1},{date:'1448-07-08',count:5}]);
r=aggregateAds(rows,manifest,{region:'الرياض',city:'مدينة مشتركة'});assert.equal(r.count,1);assert.equal(r.totalArea,100);
r=aggregateAds(rows,manifest,{region:'مكة المكرمة',month:'1448-07',area:'large'});assert.equal(r.count,1);assert.equal(r.totalArea,1000);
r=aggregateAds(rows,manifest,{area:'unknown'});assert.equal(r.count,2);assert.equal(r.averageArea,null);
r=aggregateAds(rows,manifest,{day:'1448-06-21'});assert.equal(r.count,1);
r=aggregateAds(rows,manifest,{region:'غير موجودة'});assert.equal(r.count,0);assert.equal(r.cityCount,0);assert.equal(r.averageArea,null);
console.log('Analytics: counts, same-named cities, repeated names, area boundaries, unknown areas, dates and combined filters passed');
const typed=rows.map((row,i)=>[...row,'',0,[1,2,3,null,2,1][i]]);
const distribution=aggregateAds(typed,manifest);
assert.deepEqual(distribution.types.map(t=>[t.count,t.totalArea,t.knownArea]),[[2,100,1],[2,500,1],[1,1000,1],[1,5000,1]]);
assert.equal(aggregateAds(typed,manifest,{type:'2',area:'unknown'}).count,1);
assert.equal(aggregateAds(rows,manifest).types[3].count,rows.length);
