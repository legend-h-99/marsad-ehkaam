importScripts('analytics.js?v=4');
let records = [], searches = [], manifest = null;
const normalize = s => String(s || '').replace(/[\u064b-\u065f\u0670ـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim().toLowerCase();
self.onmessage = async ({data}) => {
  try {
    if (data.type === 'init') {
      const response = await fetch(new URL('data/manifest.json', self.location.href), {cache:'no-store'});
      if (!response.ok) throw new Error('manifest');
      const next = await response.json();
      if (!next.complete || next.version !== 1 || !/^ads-[a-f0-9]{16}\.json$/.test(next.file)) throw new Error('invalid manifest');
      if (!manifest || manifest.file !== next.file) {
        const content = await fetch(new URL('data/' + next.file, self.location.href));
        if (!content.ok) throw new Error('data');
        const rows = await content.json();
        if (!Array.isArray(rows) || rows.length !== next.count) throw new Error('incomplete data');
        records = rows;
        searches = rows.map(row => normalize(row[1]));
      }
      manifest = next;
      self.postMessage({type:'ready', manifest});
    } else if (data.type === 'catalog' && manifest) {
      const regionId=manifest.regions.indexOf(data.region);
      const cityNames=new Set(), months=new Set();
      for(const row of records){
        months.add(row[5].slice(0,7));
        if(!data.region||row[2]===regionId)cityNames.add(row[3]);
      }
      self.postMessage({type:'catalog',id:data.id,cities:[...cityNames].sort((a,b)=>a.localeCompare(b,'ar')),months:[...months].sort().reverse()});
    } else if (data.type === 'analytics' && manifest) {
      self.postMessage({type:'analytics',id:data.id,stats:aggregateAds(records,manifest,data.filters)});
    } else if (data.type === 'search' && manifest) {
      const terms = normalize(data.q).split(' ').filter(Boolean);
      const region = manifest.regions.indexOf(data.region);
      const result = [];
      for (let i = 0; i < records.length; i++) {
        if (data.region && records[i][2] !== region) continue;
        if (terms.every(term => searches[i].includes(term))) result.push(i);
      }
      const page = Math.min(Math.max(1, Number(data.page) || 1), Math.max(1, Math.ceil(result.length / 12)));
      const elapsed = Math.max(0, Math.floor((Date.now() - Date.parse(manifest.generatedAt)) / 86400000));
      const items = result.slice((page - 1) * 12, page * 12).map(i => {
        const a = records[i];
        return {requestId:a[0], ownerName:a[1], regionName:manifest.regions[a[2]], cityName:a[3], area:a[4], publishingDate:a[5], adsEndDate:a[6], remainingDays:Math.max(0, a[7] - elapsed)};
      });
      self.postMessage({type:'results', id:data.id, items, total:result.length, page});
    }
  } catch (error) { self.postMessage({type:'error'}); }
};
