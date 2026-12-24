import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import subprocess
from scripts.build_site import build, collect, fetch, validate_page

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
            self.assertEqual(len(rows),manifest['count']);self.assertEqual(rows[0][1],'أحمد المالكي');self.assertEqual(len(rows[0]),9)
            self.assertNotIn('latitude',json.dumps(rows))
    def test_count_change_retains_previous_deployment(self):
        with patch('scripts.build_site.fetch',side_effect=[{'totalCount':1,'items':[ad(1)]},{'totalCount':2,'items':[ad(1)]}]):
            with self.assertRaises(ValueError):collect()

class AuthenticationTests(unittest.TestCase):
    def test_missing_token_does_not_contact_source(self):
        with patch.dict('os.environ', {}, clear=True), patch('scripts.build_site.subprocess.run') as run:
            with self.assertRaisesRegex(RuntimeError, 'EHKAAM_ACCESS_TOKEN'):
                fetch(0)
            run.assert_not_called()

    def test_token_sent_on_stdin_not_command_line(self):
        response = subprocess.CompletedProcess([], 0, json.dumps({'totalCount':1,'items':[ad(1)]}).encode())
        with patch.dict('os.environ', {'EHKAAM_ACCESS_TOKEN':'test-token'}), patch('scripts.build_site.subprocess.run', return_value=response) as run:
            fetch(0)
            self.assertNotIn('test-token', str(run.call_args.args))
            self.assertEqual(run.call_args.kwargs['input'], b'Authorization: Bearer test-token\n')

    def test_expired_token_is_not_retried_or_exposed(self):
        error = subprocess.CalledProcessError(22, ['curl'], stderr=b'curl: (22) The requested URL returned error: 401')
        with patch.dict('os.environ', {'EHKAAM_ACCESS_TOKEN':'test-token'}), patch('scripts.build_site.subprocess.run', side_effect=error) as run, patch('scripts.build_site.time.sleep') as sleep:
            with self.assertRaisesRegex(RuntimeError, 'Renew EHKAAM_ACCESS_TOKEN') as caught:
                fetch(0)
            self.assertNotIn('test-token', str(caught.exception))
            self.assertEqual(run.call_count, 1)
            sleep.assert_not_called()

    def test_reject_header_injection(self):
        with patch.dict('os.environ', {'EHKAAM_ACCESS_TOKEN':'token\nInjected: value'}), patch('scripts.build_site.subprocess.run') as run:
            with self.assertRaises(ValueError):
                fetch(0)
            run.assert_not_called()
