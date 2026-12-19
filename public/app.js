const $ = s => document.querySelector(s), fmt = n => new Intl.NumberFormat('ar-SA').format(n);
let current = 1, request = 0, ready = false, refreshing = false, manifest = null;
const initial = new URLSearchParams(location.search);
$('#q').value = initial.get('q') || '';
function el(tag, text, cls) { const n = document.createElement(tag); n.textContent = text; if(cls) n.className = cls; return n; }
const worker = new Worker('search-worker.js?v=2');
function search() {
  if (!ready) { if (!refreshing) initialize(); return; }
  const id = ++request;
  $('#cards').setAttribute('aria-busy','true');
  worker.postMessage({type:'search', q:$('#q').value, region:$('#region').value, page:current, id});
  const params = new URLSearchParams();
  if ($('#q').value.trim()) params.set('q', $('#q').value.trim());
  if ($('#region').value) params.set('region', $('#region').value);
  history.replaceState(null, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
}
function initialize() { refreshing = true; if(!ready) $('#notice').textContent = 'جارٍ تحميل فهرس الإعلانات الكامل…'; worker.postMessage({type:'init'}); }
function guide(ad) {
  $('#guide-name').textContent = ad.ownerName;
  $('#guide-reference').textContent = `رقم الطلب: ${ad.requestId} · ${ad.regionName} · ${ad.cityName} · ${fmt(ad.area)} م²`;
  $('#guide-end').textContent = 'تاريخ نهاية الإعلان بحسب آخر تحديث: ' + ad.adsEndDate.replaceAll('-', '/') + ' هـ. تحقّق من الموعد في الإعلان الرسمي قبل اتخاذ إجراء.';
  $('#copy-reference').onclick = async () => {
    try { await navigator.clipboard.writeText(`${ad.ownerName}\nرقم الطلب: ${ad.requestId}\n${ad.regionName} - ${ad.cityName}\nالمساحة: ${ad.area} م²\nhttps://ehkaam.sa/published-ads`); $('#copy-reference').textContent = 'نُسخت بيانات الإعلان'; }
    catch { $('#copy-reference').textContent = 'انسخ رقم الطلب الظاهر أعلاه'; }
  };
  $('#copy-reference').textContent = 'نسخ بيانات الإعلان';
  $('#guide-dialog').showModal();
}
function render(d) {
  if(d.id !== request) return;
  current = d.page;
  $('#cards').setAttribute('aria-busy','false');
  $('#count').textContent = fmt(d.total) + ' نتيجة';
  $('#result-title').textContent = $('#q').value.trim() ? 'نتائج البحث' : 'الإعلانات المنشورة';
  $('#cards').replaceChildren();
  for (const a of d.items) {
    const card = el('article','','card'), top = el('div','','card-top');
    top.append(el('span', a.remainingDays > 0 ? 'متبقٍ نحو ' + fmt(a.remainingDays) + ' يوم' : 'راجع مدة الإعلان', 'tag'), el('span', '# ' + a.requestId, 'number'));
    card.append(top, el('h3', a.ownerName), el('div', '⌖ ' + a.regionName + ' · ' + a.cityName, 'location'));
    const details = el('div','','details');
    for (const [label,val] of [['المساحة',fmt(a.area)+' م²'],['تاريخ النشر',a.publishingDate.replaceAll('-','/')+' هـ']]) {
      const row = el('span',label); row.append(el('b',val)); details.append(row);
    }
    const link = el('a','مراجعة الإعلانات في إحكام ↗'); link.href = 'https://ehkaam.sa/published-ads'; link.target='_blank'; link.rel='noopener';
    const steps = el('button','ماذا بعد ظهور الاسم؟','guide-button'); steps.type='button'; steps.onclick=()=>guide(a);
    card.append(details, link, steps); $('#cards').append(card);
  }
  if (!d.items.length) $('#cards').append(el('div','لم نجد إعلانًا يوافق البحث في الفهرس المنشور. جرّب جزءًا من الاسم أو اختر جميع المناطق؛ وراجع إحكام للإعلانات الأحدث.','empty'));
  $('#page').textContent = fmt(current) + ' / ' + fmt(Math.max(1,Math.ceil(d.total/12)));
  $('#prev').disabled = current <= 1; $('#next').disabled = current*12 >= d.total;
}
worker.onmessage = ({data}) => {
  if (data.type === 'ready') {
    const firstLoad = !ready;
    manifest=data.manifest; ready=true; refreshing=false;
    $('#indexed').textContent=fmt(manifest.count); $('#regions').textContent=fmt(manifest.regions.length);
    $('#updated').textContent=new Date(manifest.generatedAt).toLocaleString('ar-SA',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'});
    const selected = firstLoad ? initial.get('region') || '' : $('#region').value;
    $('#region').replaceChildren(new Option('جميع المناطق',''), ...manifest.regions.map(x=>new Option(x,x)));
    $('#region').value=manifest.regions.includes(selected)?selected:'';
    $('#notice').textContent = Date.now()-Date.parse(manifest.generatedAt)>36*3600000 ? 'مضى أكثر من يوم ونصف على آخر تحديث. راجع المصدر الرسمي لأحدث الإعلانات والمواعيد.' : 'الفهرس كامل بحسب آخر جلب ناجح. وقت التحديث بتوقيت السعودية، والمدة المتبقية تقريبية؛ الإعلان الرسمي هو المرجع.';
    search();
  } else if(data.type === 'results') render(data);
  else if(data.type === 'error') {
    refreshing=false; $('#cards').setAttribute('aria-busy','false');
    $('#notice').textContent=ready?'تعذّر فحص التحديث؛ يبقى الفهرس المحمّل متاحًا.':'تعذّر تحميل الفهرس. اضغط «البحث عن إعلان» لإعادة المحاولة، أو راجع إحكام.';
  }
};
worker.onerror=()=>{refreshing=false;$('#notice').textContent='تعذّر تشغيل البحث. أعد تحميل الصفحة أو راجع المصدر الرسمي.'};
$('#search').addEventListener('submit', e=>{e.preventDefault();current=1;search()});
$('#prev').onclick=()=>{current--;search()}; $('#next').onclick=()=>{current++;search()};
$('#close-guide').onclick=()=>$('#guide-dialog').close();
$('#guide-dialog').addEventListener('click', e=>{if(e.target===$('#guide-dialog'))$('#guide-dialog').close()});
initialize();
setInterval(()=>{if(document.visibilityState==='visible'&&!refreshing)initialize()},300000);
