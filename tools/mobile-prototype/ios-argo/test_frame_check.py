import unittest
from frame_check import edge

class EdgeTest(unittest.TestCase):
    def test_light_foreground_edge(self):
        sample = (bytes([230])*620 + bytes([250])*586)*2622
        self.assertEqual(edge(sample,620.2),620)
        with self.assertRaises(ValueError):
            edge(sample,625)

    def test_dark_foreground_edge(self):
        sample = (bytes([26])*620 + bytes([10])*586)*2622
        self.assertEqual(edge(sample,620.2,dark=True),620)
        with self.assertRaises(ValueError):
            edge(sample,620.2)

    def test_static_and_reversed(self):
        for row in (bytes([245])*1206, bytes([250])*620 + bytes([230])*586):
            with self.assertRaises(ValueError):
                edge(row*2622,620)
