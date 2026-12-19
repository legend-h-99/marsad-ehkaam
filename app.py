import argparse, datetime, json, os, re, sqlite3, subprocess, threading, time
from concurrent.futures import ThreadPoolExecutor
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from pathlib import Path
ROOT=Path(__file__).resolve().parent
DB=ROOT/'data/ads.sqlite'
SOURCE='https://services.ehkaam.sa/api/app/adsAppServices/adsList'
lock=threading.Lock()
def normalize(s):
    s=re.sub('[\u064b-\u065f\u0670ـ]','',s or '')
    return re.sub(r'\s+',' ',s.translate(str.maketrans('أإآٱى','ااااي'))).strip().lower()
def connect():
    c=sqlite3.connect(DB);c.row_factory=sqlite3.Row
    c.executescript('CREATE TABLE IF NOT EXISTS ads(id INTEGER PRIMARY KEY,name TEXT,search TEXT,region TEXT,city TEXT,body TEXT); CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT);')
    return c
def meta(c,k,v):c.execute('INSERT OR REPLACE INTO meta VALUES(?,?)',(k,str(v)))
def save(c,items):
    for a in items:
        c.execute('INSERT OR REPLACE INTO ads VALUES(?,?,?,?,?,?)',(a['requestId'],a.get('ownerName','').strip(),normalize(a.get('ownerName','')),a.get('regionName',''),a.get('cityName',''),json.dumps(a,ensure_ascii=False)))
def fetch(offset,size=1000):
    p=subprocess.run(['curl','--fail','--silent','--show-error','--retry','2','--retry-all-errors','--retry-delay','2','--max-time','30',f'{SOURCE}?skipCount={offset}&maxResultCount={size}'],capture_output=True,text=True,check=True)
    r=json.loads(p.stdout)
    if not isinstance(r.get('items'),list) or not isinstance(r.get('totalCount'),int):raise ValueError('Unexpected source response')
    return r
def sync():
    if not lock.acquire(False):return
    c=connect()
    try:
        meta(c,'syncing','1');c.commit()
        # A staging table keeps the previous complete snapshot available during refresh.
        c.execute('DROP TABLE IF EXISTS incoming');c.execute('CREATE TABLE incoming AS SELECT * FROM ads WHERE 0');c.commit()
        first=fetch(0);total=first['totalCount'];offset=0
        def store_page(r):
            nonlocal offset
            items=r['items']
            if not items and offset<total:raise ValueError('Source returned an incomplete page')
            for a in items:
                c.execute('INSERT INTO incoming VALUES(?,?,?,?,?,?)',(a['requestId'],a.get('ownerName','').strip(),normalize(a.get('ownerName','')),a.get('regionName',''),a.get('cityName',''),json.dumps(a,ensure_ascii=False)))
            offset+=len(items);meta(c,'progress',offset);meta(c,'sourceTotal',total);c.commit()
        store_page(first)
        with ThreadPoolExecutor(max_workers=3) as pool:
            for r in pool.map(fetch,range(len(first['items']),total,1000)):
                store_page(r)
        unique=c.execute('SELECT count(DISTINCT id) FROM incoming').fetchone()[0]
        if unique!=total:raise ValueError('Source changed while fetching; previous snapshot retained')
        c.execute('BEGIN');c.execute('DELETE FROM ads');c.execute('INSERT INTO ads SELECT * FROM incoming');meta(c,'lastSync',datetime.datetime.now(datetime.timezone.utc).isoformat());meta(c,'complete','1');meta(c,'error','');c.commit()
    except Exception as e:
        c.rollback();meta(c,'error',str(e)[:300]);c.commit();print('Sync failed:',e,flush=True)
    finally:
        meta(c,'syncing','0');c.commit();c.close();lock.release()
def scheduler():
    while True:
        sync()
        c=connect();status=dict(c.execute('SELECT key,value FROM meta'));c.close()
        time.sleep(900 if status.get('error') else 86400)
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(ROOT/'public'),**kwargs)
    def do_GET(self):
        u=urlparse(self.path)
        if u.path!='/api/ads':return super().do_GET()
        p=parse_qs(u.query);q=normalize(p.get('q',[''])[0]);region=p.get('region',[''])[0]
        try:page=max(1,int(p.get('page',['1'])[0]))
        except ValueError:page=1
        c=connect();where=[];args=[]
        for term in q.split():where.append("instr(search,?)>0");args.append(term)
        if region:where.append('region=?');args.append(region)
        clause=(' WHERE '+' AND '.join(where)) if where else ''
        count=c.execute('SELECT count(*) FROM ads'+clause,args).fetchone()[0]
        rows=c.execute('SELECT body FROM ads'+clause+' ORDER BY json_extract(body,\'$.publishingDate\') DESC,id DESC LIMIT 12 OFFSET ?',args+[(page-1)*12]).fetchall()
        result={'items':[json.loads(r[0]) for r in rows],'total':count,'page':page,'regions':[r[0] for r in c.execute('SELECT DISTINCT region FROM ads ORDER BY region')],'indexed':c.execute('SELECT count(*) FROM ads').fetchone()[0],'meta':dict(c.execute('SELECT key,value FROM meta'))};c.close()
        body=json.dumps(result,ensure_ascii=False).encode();self.send_response(200);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(body)
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--sync',action='store_true');parser.add_argument('--port',type=int,default=8000);parser.add_argument('--no-scheduler',action='store_true');a=parser.parse_args()
    ROOT.joinpath('data').mkdir(exist_ok=True);connect().close()
    if a.sync:sync()
    else:
        if not a.no_scheduler:threading.Thread(target=scheduler,daemon=True).start()
        print(f'http://localhost:{a.port}',flush=True);ThreadingHTTPServer(('127.0.0.1',a.port),Handler).serve_forever()
