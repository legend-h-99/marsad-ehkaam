const $=s=>document.querySelector(s);
const fmt=(number,digits=0)=>new Intl.NumberFormat('ar-SA',{maximumFractionDigits:digits}).format(number);
const compact=n=>n>=1e9?fmt(n/1e9,1)+' مليار':n>=1e6?fmt(n/1e6,1)+' مليون':fmt(n,1);
const el=(tag,text='',cls='')=>{const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node};
const initial=new URLSearchParams(location.search);
let manifest=null,stats=null,requestId=0,catalogId=0,selectedDay=initial.get('day')||'',pendingCity=initial.get('city')||'';
let requestedFilters=null,initialCatalog=true;
const worker=new Worker('search-worker.js?v=4');
function filters(){return{type:$('#stats-type').value,region:$('#stats-region').value,city:$('#stats-city').value,month:$('#stats-month').value,area:$('#stats-area').value,day:selectedDay}}
function busy(){requestId++;$('#dashboard-content').setAttribute('aria-busy','true');$('#export-stats').disabled=true}
function catalog(){if(!manifest)return;busy();worker.postMessage({type:'catalog',id:++catalogId,region:$('#stats-region').value})}
function compute(){
  if(!manifest)return;
  busy();requestedFilters=filters();worker.postMessage({type:'analytics',id:requestId,filters:requestedFilters});
  const params=new URLSearchParams();for(const[key,value]of Object.entries(requestedFilters))if(value)params.set(key,value);
  history.replaceState(null,'',location.pathname+(params.size?'?'+params:''));
  $('#active-day').replaceChildren();$('#active-day').hidden=!selectedDay;
  if(selectedDay){const button=el('button','تاريخ النشر: '+selectedDay.replaceAll('-','/')+' هـ ×');button.type='button';button.onclick=()=>{selectedDay='';compute()};$('#active-day').append(button)}
  const region=requestedFilters.region;$('#browse-filtered').href=region?'./?'+new URLSearchParams({region}):'./';
  $('#browse-filtered').textContent=region?'تصفّح إعلانات المنطقة ←':'تصفّح جميع الإعلانات ←';
}
function rankBar(label,count,max,total,onclick){
  const button=el('button','','rank-row');button.type='button';button.title=label+' — '+fmt(count)+' إعلان';
  const labels=el('span','','rank-labels'),number=el('span','','rank-number');number.append(el('span',fmt(count)),el('small',percentage(count,total)));
  labels.append(el('span',label,'rank-name'),number);
  const track=el('span','','rank-track'),fill=el('span','','rank-fill');fill.style.width=(max?count/max*100:0)+'%';if(!count)fill.style.minWidth='0';track.append(fill);
  button.append(labels,track);button.onclick=onclick;return button;
}
function percentage(value,total){if(!total)return'—';const p=value/total*100;return p>99.9&&p<100?'أكثر من ٩٩٫٩٪':p>0&&p<0.1?'أقل من ٠٫١٪':fmt(p,1)+'٪'}
function empty(container){container.replaceChildren(el('p','لا توجد بيانات ضمن الاختيارات الحالية.','chart-hint'))}
function render(data){
  if(data.id!==requestId)return;
  stats=data.stats;$('#dashboard-content').setAttribute('aria-busy','false');$('#export-stats').disabled=!stats.count;
  $('#retry-stats').hidden=true;
  renderLand();
  $('#metric-count').textContent=fmt(stats.count);$('#metric-share').textContent=percentage(stats.count,manifest.count)+' من '+fmt(manifest.count)+' إعلان في الفهرس';
  $('#metric-cities').textContent=fmt(stats.cityCount);$('#metric-regions').textContent='في '+fmt(stats.regionCount)+' منطقة ضمن الاختيارات';
  $('#metric-area').textContent=stats.knownArea?compact(stats.totalArea):'—';
  $('#metric-area').title=stats.knownArea?fmt(stats.totalArea,2)+' م²':'لا توجد مساحات معلومة';
  $('#metric-average').textContent=stats.averageArea===null?'—':fmt(stats.averageArea,1);$('#metric-average').title=stats.averageArea===null?'لا توجد مساحات معلومة':'متر مربع';
  $('#metric-area-note').textContent='م² · '+fmt(stats.unknownArea)+' إعلان بمساحة غير معلومة';
  $('#area-known').textContent=fmt(stats.knownArea);$('#stats-empty').hidden=stats.count>0;
  const stale=Date.now()-Date.parse(manifest.generatedAt)>36*3600000;
  $('#dashboard-notice').textContent=stale?'مضى أكثر من يوم ونصف على آخر تحديث. تخص الأرقام الفهرس المحفوظ؛ راجع المصدر لأحدث الإعلانات.':'الأرقام حسب آخر فهرس مكتمل؛ تتغير الرسوم جميعها بحسب اختياراتك.';
  const leading=stats.regionRows[0],peak=[...stats.dateRows].sort((a,b)=>b.count-a.count)[0];
  $('#insight-region').textContent=leading?.name||'لا توجد نتائج';
  $('#insight-region-note').textContent=leading?fmt(leading.count)+' إعلان · '+percentage(leading.count,stats.count)+' من المعروض':'غيّر المرشحات لعرض البيانات.';
  $('#insight-date').textContent=peak?peak.date.replaceAll('-','/')+' هـ':'—';
  $('#insight-date-note').textContent=peak?fmt(peak.count)+' إعلان في هذا التاريخ، بحسب المصدر.':'لا توجد تواريخ ضمن الاختيارات.';
  $('#insight-coverage').textContent=percentage(stats.knownArea,stats.count);
  $('#insight-coverage-note').textContent=fmt(stats.knownArea)+' من '+fmt(stats.count)+' إعلان بمساحة معلومة.';
  const regions=$('#region-bars');regions.replaceChildren();
  for(const row of stats.regionRows)regions.append(rankBar(row.name,row.count,stats.regionRows[0].count,stats.count,()=>{selectedDay='';$('#stats-region').value=row.name;pendingCity='';catalog()}));
  if(!stats.regionRows.length)empty(regions);
  const cities=$('#city-bars');cities.replaceChildren();
  for(const row of stats.cityRows.slice(0,10)){
    const label=requestedFilters.region||row.city===row.region?row.city:row.city+' · '+row.region;
    cities.append(rankBar(label,row.count,stats.cityRows[0].count,stats.count,()=>{selectedDay='';$('#stats-region').value=row.region;pendingCity=row.city;catalog()}));
  }
  if(!stats.cityRows.length)empty(cities);
  const areas=$('#area-bars');areas.replaceChildren();
  if(stats.count)for(const row of stats.buckets)areas.append(rankBar(row.label,row.count,Math.max(...stats.buckets.map(x=>x.count)),stats.count,()=>{selectedDay='';$('#stats-area').value=row.id;compute()}));else empty(areas);
  const chart=$('#date-chart'),table=$('#date-table');chart.replaceChildren();table.replaceChildren();
  const dates=stats.dateRows.slice(-30),max=Math.max(0,...dates.map(x=>x.count));
  if(dates.length){
    const plot=el('div','','date-plot'+(dates.length>8?' many-dates':''));plot.setAttribute('role','group');plot.setAttribute('aria-label','أعداد الإعلانات حسب تاريخ النشر الهجري');
    for(const row of dates){
      const label=row.date.replaceAll('-','/'),button=el('button','','date-column');button.type='button';button.title=label+' هـ — '+fmt(row.count)+' إعلان';button.setAttribute('aria-label',button.title);
      const bar=el('span','','date-column-bar');bar.style.height=Math.max(3,row.count/max*155)+'px';bar.setAttribute('aria-hidden','true');
      button.append(el('span',fmt(row.count),'date-column-count'),bar,el('span',label,'date-column-label'));
      button.onclick=()=>{selectedDay=row.date;compute()};plot.append(button);
      const tr=el('tr');tr.append(el('td',label+' هـ'),el('td',fmt(row.count)));table.append(tr);
    }chart.append(plot);
  }else empty(chart);
}
worker.onmessage=({data})=>{
  if(data.type==='ready'){
    manifest=data.manifest;
    $('#dashboard-updated').textContent=new Date(manifest.generatedAt).toLocaleString('ar-SA',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'});
    const region=$('#stats-region');region.replaceChildren(new Option('جميع المناطق',''),...manifest.regions.map(name=>new Option(name,name)));
    region.value=manifest.regions.includes(initial.get('region'))?initial.get('region'):'';
    const typeFilter=$('#stats-type');
    typeFilter.value=[...typeFilter.options].some(o=>o.value===initial.get('type'))?initial.get('type'):'';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(selectedDay))selectedDay='';
    const area=initial.get('area')||'';$('#stats-area').value=[...$('#stats-area').options].some(option=>option.value===area)?area:'';catalog();
  }else if(data.type==='catalog'){
    if(data.id!==catalogId)return;
    const city=$('#stats-city');city.replaceChildren(new Option('جميع المدن',''),...data.cities.map(name=>new Option(name,name)));
    city.value=data.cities.includes(pendingCity)?pendingCity:'';pendingCity='';
    const month=$('#stats-month'),selected=initialCatalog?(initial.get('month')||''):month.value;initialCatalog=false;
    month.replaceChildren(new Option('جميع الأشهر',''),...data.months.map(value=>new Option(value.replace('-','/')+' هـ',value)));month.value=data.months.includes(selected)?selected:'';
    for(const select of document.querySelectorAll('#filters select'))select.disabled=false;
    compute();
  }else if(data.type==='analytics')render(data);
  else if(data.type==='error')failure();
};
function failure(){$('#dashboard-notice').textContent='تعذّر تحديث الإحصائيات. أعد المحاولة؛ الأرقام المعروضة تخص الاختيارات السابقة.';$('#retry-stats').hidden=false;$('#export-stats').disabled=true}
worker.onerror=failure;
$('#retry-stats').onclick=()=>{if(manifest){pendingCity=$('#stats-city').value;catalog()}else worker.postMessage({type:'init'})};
$('#stats-region').onchange=()=>{selectedDay='';pendingCity='';catalog()};
for(const id of ['#stats-type','#stats-city','#stats-month','#stats-area'])$(id).onchange=()=>{selectedDay='';compute()};
$('#filters').onsubmit=e=>{e.preventDefault();compute()};
$('#reset-filters').onclick=()=>{selectedDay='';pendingCity='';for(const select of document.querySelectorAll('#filters select'))select.value='';catalog()};
function csvCell(value){let text=String(value??'');if(/^[=+@\-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"'}
$('#export-stats').onclick=()=>{
  if(!stats?.count)return;
  const areaLabel=$('#stats-area').selectedOptions[0]?.textContent||'جميع المساحات';
  const rows=[['المنطقة','المدينة','عدد الإعلانات','مجموع المساحات المعلومة م²','متوسط المساحة المعلومة م²','إعلانات بمساحة غير معلومة','شهر النشر الهجري','يوم النشر الهجري','مرشح المساحة','وقت تحديث الفهرس UTC','نوع العقار']];
  for(const row of stats.cityRows)rows.push([row.region,row.city,row.count,row.knownArea?Number(row.totalArea.toFixed(2)):'',row.knownArea?Number((row.totalArea/row.knownArea).toFixed(2)):'',row.count-row.knownArea,requestedFilters.month,requestedFilters.day,areaLabel,manifest.generatedAt,$("#stats-type").selectedOptions[0]?.textContent]);
  const blob=new Blob(['\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),link=el('a');link.href=url;link.download='marsad-statistics-'+manifest.generatedAt.slice(0,10)+'.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
worker.postMessage({type:'init'});

let byArea=true;
const palette=['#ebbb68','#59d6c1','#9cb6ff','#a4b5b3'];
function renderLand(){
  if(!stats)return;
  const total=byArea?stats.totalArea:stats.count;
  const list=$('#land-list'), stops=[];
  list.replaceChildren();
  let offset=0;
  stats.types.forEach((type,i)=>{
    const value=byArea?type.totalArea:type.count;
    const width=total?100*value/total:0;
    stops.push(palette[i]+' '+offset+'% '+(offset+width)+'%');
    offset+=width;
    const option=$('#stats-type').options[i+1];
    const row=el('button','','land-row');
    row.style.setProperty('--tone',palette[i]);
    row.setAttribute('aria-pressed',String(option.selected));
    row.disabled=!type.count&&!option.selected;
    row.onclick=()=>{$('#stats-type').value=option.selected?'':type.id;compute()};
    const title=el('b',option.textContent);
    title.append(el('span',byArea&&type.count&&!type.knownArea?'—':percentage(value,total)));
    const bar=el('div','','land-bar'),fill=el('div');
    fill.style.width=width+'%';bar.append(fill);
    const avg=type.knownArea?fmt(type.totalArea/type.knownArea,1)+' م²':'—';
    row.append(title,bar,el('small',fmt(type.count)+' إعلان · '+(type.knownArea?fmt(type.totalArea,2)+' م²':'المساحة غير متاحة')+' · المتوسط '+avg));
    list.append(row);
  });
  $('.ring').style.background=total?'conic-gradient('+stops.join(',')+')':'#48635e';
  $('#ring-value').textContent=byArea&&!stats.knownArea?'—':compact(total);
  $('#ring-unit').textContent=byArea?'متر مربع':'إعلان';
  const missing=stats.types[3].count;
  const coverage=missing
    ? 'بيانات النوع ناقصة في '+fmt(missing)+' من '+fmt(stats.count)+' إعلان. تظهر هذه الإعلانات ضمن «غير مصنّف».'
    : 'نوع العقار متاح لكل الإعلانات المعروضة.';
  $('#coverage').textContent=stats.count?coverage+' اضغط على النوع لتطبيق التصفية أو إلغائها.':'لا توجد نتائج.';
  $('#by-area').setAttribute('aria-pressed',String(byArea));
  $('#by-count').setAttribute('aria-pressed',String(!byArea));
}
$('#by-area').onclick=()=>{byArea=true;renderLand()};
$('#by-count').onclick=()=>{byArea=false;renderLand()};
