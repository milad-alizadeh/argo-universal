import unittest
from camera_report import geometry


class Geometry(unittest.TestCase):
    views = """ RNSNavigationBar {{0, 62}, {402, 54}} safe 0 0
 react_native_keyboard_controller.KeyboardTrackingView {{0, 572}, {402, 0}} safe 0 0"""

    def measure(self, top, button):
        return geometry(self.views, {'bounds':[16,top,370,64]},
                        [{'label':'Scan instead','box':[16,button,370,44]}])

    def test_both_overlaps(self):
        row = self.measure(16,546)
        self.assertEqual((-100,-18),(row['input_clearance'],row['scan_clearance']))

    def test_clearance_respects_actual_edges(self):
        row = self.measure(132,512)
        self.assertEqual((16,16),(row['input_clearance'],row['scan_clearance']))

    def test_reject_ambiguous_header(self):
        self.views += '\n RNSNavigationBar {{0, 62}, {402, 54}}'
        with self.assertRaises(ValueError):
            self.measure(132,512)
