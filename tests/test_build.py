import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from scripts.build_site import build, collect, validate_page

def ad(i):
    return {'requestId':i,'ownerName':'أحمد المالكي','regionName':'مكة المكرمة','cityName':'الطائف','area':500,'publishingDate':'1448-07-08T00:00:00','adsEndDate':'1448-08-08T00:00:00','remainingDays':28}

class BuildTests(unittest.TestCase):
    def test_reject_truncated_page(self):
        with self.assertRaises(ValueError):validate_page({'totalCount':1000,'items':[ad(1)]},0)
    def test_duplicate_snapshot_not_published(self):
        with patch('scripts.build_site.fetch',return_value={'totalCount':2,'items':[ad(1),ad(1)]}):
            with self.assertRaises(ValueError):collect()
    def test_export_only_public_fields_and_manifest_matches(self):
        with tempfile.TemporaryDirectory() as directory:
            entry=ad(7);entry['latitude']=123
            manifest=build([entry],Path(directory)/'site')
            rows=json.loads((Path(directory)/'site/data'/manifest['file']).read_text())
            self.assertEqual(len(rows),manifest['count']);self.assertEqual(rows[0][1],'أحمد المالكي');self.assertEqual(len(rows[0]),8)
            self.assertNotIn('latitude',json.dumps(rows))
    def test_count_change_retains_previous_deployment(self):
        with patch('scripts.build_site.fetch',side_effect=[{'totalCount':1,'items':[ad(1)]},{'totalCount':2,'items':[ad(1)]}]):
            with self.assertRaises(ValueError):collect()
