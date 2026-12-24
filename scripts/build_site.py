"""Fetch a complete public Ehkaam snapshot and build an atomic Pages artifact."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import time

SOURCE = 'https://services.ehkaam.sa/api/app/adsAppServices/adsList'
ROOT = Path(__file__).resolve().parents[1]
SIZE = 1000

def validate_page(data, offset, size=SIZE):
    if not isinstance(data, dict) or type(data.get('totalCount')) is not int or data['totalCount'] < 0:
        raise ValueError('Invalid totalCount')
    items = data.get('items')
    if not isinstance(items, list) or len(items) != min(size, max(0, data['totalCount'] - offset)):
        raise ValueError(f'Incomplete page at offset {offset}')
    for item in items:
        if type(item.get('requestId')) is not int or not isinstance(item.get('ownerName'), str):
            raise ValueError('Invalid public ad')
        for key in ('regionName', 'cityName', 'publishingDate', 'adsEndDate'):
            if not isinstance(item.get(key), str):
                raise ValueError(f'Missing {key}')
    return data

def fetch(offset):
    token = os.environ.get('EHKAAM_ACCESS_TOKEN', '').strip()
    if not token:
        raise RuntimeError('Ehkaam requires authentication. Configure the EHKAAM_ACCESS_TOKEN repository secret with an authorized Bearer access token; no data was published.')
    if any(character in token for character in ('\r', '\n')):
        raise ValueError('EHKAAM_ACCESS_TOKEN must be a single-line access token')
    last = None
    for attempt in range(5):
        try:
            result = subprocess.run(
                ['curl', '--fail', '--silent', '--show-error', '--compressed',
                 '--connect-timeout', '20', '--max-time', '120',
                 '--header', 'Accept: application/json', '--header', '@-',
                 f'{SOURCE}?skipCount={offset}&maxResultCount={SIZE}'],
                input=f'Authorization: Bearer {token}\n'.encode(),
                capture_output=True, check=True, timeout=130,
            )
            return validate_page(json.loads(result.stdout), offset)
        except (subprocess.SubprocessError, ValueError) as exc:
            last = exc
            stderr = getattr(exc, 'stderr', None)
            detail = stderr.decode('utf-8', errors='replace').strip() if isinstance(stderr, bytes) else str(stderr or exc)
            print(f'Page {offset}: attempt {attempt + 1} failed: {detail[:500]}', flush=True)
            if isinstance(exc, subprocess.CalledProcessError) and 'error: 401' in detail:
                raise RuntimeError('Ehkaam rejected the access token (HTTP 401). Renew EHKAAM_ACCESS_TOKEN through the authorized authentication flow; the previous deployment was retained.') from None
            if isinstance(exc, subprocess.CalledProcessError) and any(f'error: {code}' in detail for code in (400, 401, 403, 404, 429)):
                raise RuntimeError(f'Source rejected page {offset}: {detail[:500]}') from exc
            if attempt < 4:
                time.sleep(min(2 ** (attempt + 1), 20))
    raise RuntimeError(f'Could not fetch page {offset}: {last}')

def collect(cache=None):
    first = fetch(0)
    total = first['totalCount']
    if total == 0:
        raise ValueError('Refusing to publish an unexpectedly empty source')
    pages = {0: first['items']}
    cache_dir = Path(cache) if cache else None
    if cache_dir:
        cache_dir.mkdir(parents=True, exist_ok=True)
    offsets = []
    for offset in range(SIZE, total, SIZE):
        if cache_dir and (cache_dir / f'{offset}.json').exists():
            try:
                saved = validate_page(json.loads((cache_dir / f'{offset}.json').read_text()), offset)
                if saved['totalCount'] == total:
                    pages[offset] = saved['items']
                    continue
            except (ValueError, OSError):
                pass
        offsets.append(offset)
    print(f'Source total: {total}; cached pages: {len(pages)}', flush=True)
    with ThreadPoolExecutor(max_workers=3) as executor:
        pending = {executor.submit(fetch, offset): offset for offset in offsets}
        for future in as_completed(pending):
            offset = pending[future]
            page = future.result()
            if page['totalCount'] != total:
                raise ValueError('Source total changed during synchronization; keep the previous deployment')
            pages[offset] = page['items']
            if cache_dir:
                (cache_dir / f'{offset}.json').write_text(json.dumps(page, ensure_ascii=False))
            print(f'Fetched {sum(len(p) for p in pages.values())}/{total}', flush=True)
    items = [item for offset in sorted(pages) for item in pages[offset]]
    if len({item['requestId'] for item in items}) != total:
        raise ValueError('Duplicate or missing records; refusing to publish an incomplete snapshot')
    if fetch(0)['totalCount'] != total:
        raise ValueError('Source count changed before publication')
    return items

def build(items, output):
    out = Path(output)
    stage = out.with_name(out.name + '.building')
    if stage.exists():
        shutil.rmtree(stage)
    shutil.copytree(ROOT / 'public', stage)
    (stage / '.nojekyll').touch()
    (stage / 'data').mkdir(exist_ok=True)
    regions = sorted({item['regionName'] for item in items})
    region_ids = {name: i for i, name in enumerate(regions)}
    items.sort(key=lambda item: (item['publishingDate'], item['requestId']), reverse=True)
    rows = [[item['requestId'], item['ownerName'].strip(), region_ids[item['regionName']],
             item['cityName'], item.get('area', 0), item['publishingDate'].split('T')[0],
             item['adsEndDate'].split('T')[0], item.get('remainingDays', 0),
             item.get('realEstateType')] for item in items]
    payload = json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode()
    digest = hashlib.sha256(payload).hexdigest()[:16]
    filename = f'ads-{digest}.json'
    (stage / 'data' / filename).write_bytes(payload)
    manifest = {'version': 1, 'file': filename, 'count': len(rows), 'regions': regions,
                'generatedAt': datetime.now(timezone.utc).isoformat(),
                'source': 'https://ehkaam.sa/published-ads', 'complete': True}
    (stage / 'data' / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
    if out.exists():
        shutil.rmtree(out)
    stage.rename(out)
    print(f'Built {len(rows)} ads; data size {len(payload) / 1024 / 1024:.1f} MiB', flush=True)
    summary = f"## Ehkaam daily update\n\n- Complete records: {len(rows):,}\n- Regions: {len(regions)}\n- UTC: {manifest['generatedAt']}\n- Data: {len(payload) / 1024 / 1024:.1f} MiB\n"
    import os
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as handle:
            handle.write(summary)
    return manifest

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', default=str(ROOT / 'dist'))
    parser.add_argument('--cache', help='Optional cache for resuming this initial import only')
    args = parser.parse_args()
    build(collect(args.cache), args.output)
