import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from appearance import audit, require


class Appearance(unittest.TestCase):
    def read(self, order):
        markers = {'a': 'host: attached RNSNavigationController state 2',
                   'd': 'host: dismissal completed attached=0 presented=0',
                   'w': 'Unbalanced calls to begin/end appearance transitions'}
        with TemporaryDirectory() as folder:
            log = Path(folder)/'log.txt'
            log.write_text('\n'.join(markers[k] for k in order))
            return audit([log])

    def test_paired(self):
        require(self.read('ada'), True)

    def test_unpaired(self):
        require(self.read('a'), False)

    def test_missing_or_misordered(self):
        for order in ('', 'a', 'ad', 'aad', 'daa', 'wada', 'adwa'):
            with self.subTest(order=order), self.assertRaises(RuntimeError):
                require(self.read(order), True)
