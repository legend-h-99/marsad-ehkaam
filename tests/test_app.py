import unittest
from app import normalize
class SearchTests(unittest.TestCase):
    def test_arabic_variations(self):
        self.assertEqual(normalize('  أَحْمَد   الإبراهيميـ '), normalize('احمد الابراهيمي'))
    def test_distinct_names(self):
        self.assertNotEqual(normalize('محمد'),normalize('احمد'))
    def test_maqsura(self):
        self.assertEqual(normalize('مُوسَى'),normalize('موسي'))

import tempfile
from pathlib import Path
from unittest.mock import patch
import app
class SyncTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.db=patch.object(app,'DB',Path(self.temp.name)/'test.sqlite');self.db.start()
    def tearDown(self):self.db.stop();self.temp.cleanup()
    def test_failed_fetch_keeps_previous_snapshot(self):
        c=app.connect();app.save(c,[{'requestId':7,'ownerName':'أحمد المالكي'}]);c.commit();c.close()
        with patch.object(app,'fetch',side_effect=ValueError('offline')):app.sync()
        c=app.connect();self.assertEqual(c.execute('select name from ads').fetchone()[0],'أحمد المالكي');self.assertEqual(dict(c.execute('select * from meta'))['syncing'],'0');c.close()
    def test_complete_snapshot_replaces_previous(self):
        c=app.connect();app.save(c,[{'requestId':7,'ownerName':'قديم'}]);c.commit();c.close()
        with patch.object(app,'fetch',return_value={'totalCount':1,'items':[{'requestId':8,'ownerName':'جديد'}]}):app.sync()
        c=app.connect();self.assertEqual(c.execute('select id from ads').fetchone()[0],8);self.assertEqual(dict(c.execute('select * from meta'))['complete'],'1');c.close()
