from datetime import datetime, timezone, timedelta
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from scripts.rebuild_site import reuse_snapshot

class RebuildTests(unittest.TestCase):
    def fixture(self,age=0):
        payload=json.dumps([[7,'أحمد المالكي',0,'الطائف',100,'1448-07-08','1448-08-08',28,1]],ensure_ascii=False).encode()
        manifest={'version':1,'file':'ads-'+hashlib.sha256(payload).hexdigest()[:16]+'.json','count':1,'regions':['مكة المكرمة'],'generatedAt':(datetime.now(timezone.utc)-timedelta(hours=age)).isoformat(),'complete':True}
        return manifest,payload
    def test_rebuild_preserves_data_timestamp(self):
        manifest,payload=self.fixture()
        with tempfile.TemporaryDirectory() as folder,patch('scripts.rebuild_site.download',side_effect=[json.dumps(manifest).encode(),payload]):
            target=Path(folder)/'site';reuse_snapshot(target)
            saved=json.loads((target/'data/manifest.json').read_text())
            self.assertEqual(saved['generatedAt'],manifest['generatedAt'])
            self.assertEqual((target/'data'/manifest['file']).read_bytes(),payload)
            self.assertTrue((target/'dashboard.html').exists())
    def test_stale_snapshot_rejected(self):
        manifest,payload=self.fixture(age=25)
        with patch('scripts.rebuild_site.download',return_value=json.dumps(manifest).encode()):
            with self.assertRaises(ValueError):reuse_snapshot('unused-output')
    def test_bad_data_keeps_existing_build(self):
        manifest,payload=self.fixture()
        with tempfile.TemporaryDirectory() as folder,patch('scripts.rebuild_site.download',side_effect=[json.dumps(manifest).encode(),b'[]']):
            target=Path(folder)/'site';target.mkdir();(target/'old').write_text('keep')
            with self.assertRaises(ValueError):reuse_snapshot(target)
            self.assertEqual((target/'old').read_text(),'keep')
