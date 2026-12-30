import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import valve

class Codes(unittest.TestCase):
    def test_update(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            sid='7'*17
            code='CSGO'+'-aaaaa'*5
            auth='AAAA-AAAAA-AAAA'
            self.assertEqual(valve.sync(sid,root/'db',lambda:'test')['state'],'off')
            (root/(sid+'.auth')).write_text(auth+' '+code)
            with patch('valve.advance',side_effect=[code[:-1]+'b',None]) as fn, patch('valve.time.sleep'):
                result=valve.sync(sid,root/'db',lambda:'test')
                self.assertEqual(result['count'],1)
                self.assertNotIn(auth,str(result))
                self.assertNotIn(code,str(result))
                self.assertEqual(result,valve.sync(sid,root/'db',lambda:'test'))
                self.assertEqual(fn.call_count,2)
