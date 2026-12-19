"""Publish interface changes from a verified recent snapshot, preserving its timestamp.
Scheduled and manual full updates always use build_site.py instead.
"""
from datetime import datetime, timezone
import base64
import zlib
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
from urllib.parse import urljoin
if __package__:
    from .build_site import ROOT, build, collect
else:
    from build_site import ROOT, build, collect

PUBLISHED='https://legend-h-99.github.io/marsad-ehkaam/'

def download(url):
    return subprocess.run(['curl','--proto','=https','--proto-redir','=https','--fail','--silent','--show-error','--location','--compressed','--retry','2','--retry-all-errors','--connect-timeout','20','--max-time','120',url],capture_output=True,check=True).stdout

def reuse_snapshot(output=ROOT/'dist'):
    raw_manifest=download(urljoin(PUBLISHED,'data/manifest.json'))
    manifest=json.loads(raw_manifest)
    age=(datetime.now(timezone.utc)-datetime.fromisoformat(manifest['generatedAt'])).total_seconds()
    if not manifest.get('complete') or manifest.get('version')!=1 or not -300<=age<86400:
        raise ValueError('Published snapshot is incomplete, stale or has an invalid timestamp')
    filename=manifest['file']
    if not re.fullmatch(r'ads-[a-f0-9]{16}\.json',filename):
        raise ValueError('Invalid snapshot filename')
    payload=download(urljoin(PUBLISHED,'data/'+filename))
    if hashlib.sha256(payload).hexdigest()[:16] not in filename:
        raise ValueError('Snapshot integrity mismatch')
    rows=json.loads(payload)
    if not isinstance(rows,list) or len(rows)!=manifest['count'] or not rows:
        raise ValueError('Snapshot count mismatch')
    # One-time upgrade for the exact pre-type snapshot. No names or IDs in the
    # supplement. Each byte is the source code at that row, zero means missing.
    if hashlib.sha256(payload).hexdigest() == "92eba770c7741909f47ef8c329029a377c63389a7654c2a418881f7e706d3533":
        encoded = (ROOT / 'scripts/legacy-types.b64').read_bytes()
        codes = zlib.decompress(base64.b64decode(encoded))
        if len(codes) != len(rows):
            raise ValueError('Invalid type supplement')
        for row, code in zip(rows, codes):
            row.append(code or None)
        payload = json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode()
        filename = 'ads-' + hashlib.sha256(payload).hexdigest()[:16] + '.json'
        manifest['file'] = filename
        raw_manifest = json.dumps(manifest, ensure_ascii=False, indent=2).encode()
    if any(not isinstance(row,list) or len(row)!=9 or type(row[0]) is not int or type(row[2]) is not int or not 0<=row[2]<len(manifest['regions']) for row in rows):
        raise ValueError('Invalid snapshot rows')
    if len({row[0] for row in rows})!=len(rows):
        raise ValueError('Duplicate snapshot IDs')
    output=Path(output);stage=output.with_name(output.name+'.building')
    if stage.exists():shutil.rmtree(stage)
    shutil.copytree(ROOT/'public',stage)
    (stage/'.nojekyll').touch();(stage/'data').mkdir(exist_ok=True)
    (stage/'data'/filename).write_bytes(payload)
    (stage/'data/manifest.json').write_bytes(raw_manifest)
    if output.exists():shutil.rmtree(output)
    stage.rename(output)
    print(f'Rebuilt interface with {len(rows):,} verified ads; source update timestamp preserved: {manifest["generatedAt"]}',flush=True)
    return manifest

if __name__=='__main__':
    try:reuse_snapshot()
    except (ValueError,KeyError,TypeError,subprocess.SubprocessError) as error:
        print(f'Cannot reuse published data ({error}); fetching a fresh full snapshot.',flush=True)
        build(collect(),ROOT/'dist')
