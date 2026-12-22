/* Aggregates public ad rows. Counts refer to advertisements, never owners or approvals. */
function aggregateAds(rows, manifest, filters = {}) {
  const regionId = filters.region ? manifest.regions.indexOf(filters.region) : -1;
  const areaRanges = [
    {id:'small',label:'أقل من ٥٠٠ م²',min:0,max:500},
    {id:'medium',label:'من ٥٠٠ إلى أقل من ١٬٠٠٠ م²',min:500,max:1000},
    {id:'large',label:'من ١٬٠٠٠ إلى أقل من ٥٬٠٠٠ م²',min:1000,max:5000},
    {id:'very-large',label:'٥٬٠٠٠ م² فأكثر',min:5000,max:Infinity},
    {id:'unknown',label:'مساحة غير معلومة',min:null,max:null}
  ];
  const cities = new Map(), regions = new Map(), dates = new Map();
  const buckets = areaRanges.map(range=>({...range,count:0}));
  const types=['1','2','other','unknown'].map(id=>({id,count:0,totalArea:0,knownArea:0}));
  let count=0,totalArea=0,knownArea=0;
  for (const row of rows) {
    if(filters.region && row[2] !== regionId) continue;
    if(filters.city && row[3] !== filters.city) continue;
    if(filters.month && !row[5].startsWith(filters.month+'-')) continue;
    if(filters.day && row[5] !== filters.day) continue;
    const area=Number(row[4]), valid=Number.isFinite(area)&&area>0;
    const bucket=valid?areaRanges.findIndex(range=>range.min!==null&&area>=range.min&&area<range.max):4;
    if(filters.area && areaRanges[bucket].id !== filters.area) continue;
    const code=String(row[8]??'').trim();
    const type=types[code==='1'?0:code==='2'?1:code?2:3];
    if(filters.type && filters.type!==type.id) continue;
    type.count++;
    if(valid){type.totalArea+=area;type.knownArea++;}
    count++;
    if(valid){totalArea+=area;knownArea++;}
    buckets[bucket].count++;
    const region=manifest.regions[row[2]];
    regions.set(region,(regions.get(region)||0)+1);
    dates.set(row[5],(dates.get(row[5])||0)+1);
    // Region is part of the key because different regions may share a city name.
    const key=JSON.stringify([region,row[3]]);
    if(!cities.has(key))cities.set(key,{region,city:row[3],count:0,totalArea:0,knownArea:0});
    const city=cities.get(key);city.count++;if(valid){city.totalArea+=area;city.knownArea++;}
  }
  const cityRows=[...cities.values()].sort((a,b)=>b.count-a.count||a.city.localeCompare(b.city,'ar'));
  const regionRows=[...regions].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ar'));
  return {types,count,totalArea,knownArea,unknownArea:count-knownArea,averageArea:knownArea?totalArea/knownArea:null,
    cityCount:cityRows.length,regionCount:regionRows.length,regionRows,cityRows,
    dateRows:[...dates].sort(([a],[b])=>a.localeCompare(b)).map(([date,count])=>({date,count})),
    buckets:buckets.map(({id,label,count})=>({id,label,count}))};
}
if(typeof module!=='undefined')module.exports={aggregateAds};
