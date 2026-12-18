"""Synthetic trace rows exercise the checker only, never the app benchmark."""
import unittest
from motion import inspect, verify_pairs

def rows(push=True):
    selector = 'pushViewController:animated:' if push else 'popViewControllerAnimated:'
    entered, left = (2,1) if push else (1,2)
    xs = [350,180,20] if push else [20,180,350]
    return [[1,'touch',0],[2,'touch',3],[3,'navigation',selector,True,True],
            [4,'viewWillAppear:',entered,True],[5,'viewWillDisappear:',left,True],
            *[[10+16*i,'tick',[[2,x],[3,x*2]]] for i,x in enumerate(xs)],
            [56,'viewDidAppear:',entered,True],[57,'viewDidDisappear:',left,True]]

class MotionTests(unittest.TestCase):
    def test_two_distinct_visits(self):
        verify_pairs([(2,1),(1,2),(3,1),(1,3)])
        for invalid in ([(2,1),(1,3),(3,1),(1,2)], [(2,1),(1,2),(3,4),(4,3)]):
            with self.assertRaises(ValueError):
                verify_pairs(invalid)

    def test_foreground_both_directions(self):
        for push in (True,False):
            self.assertTrue(inspect(rows(push),push)[0]['passed'])

    def test_unrelated_or_early_motion(self):
        data = rows()
        for event in data[5:8]:
            event[2][0][1] = 0
        data[:0] = [[i,'tick',[[2,100-i*10]]] for i in (-3,-2,-1)]
        self.assertFalse(inspect(data,True)[0]['passed'])

    def test_wrong_direction(self):
        data = rows()
        for event in data[5:8]:
            event[2][0][1] *= -1
        self.assertFalse(inspect(data,True)[0]['passed'])

    def test_nonanimated_callback(self):
        data = rows()
        data[-1][3] = False
        self.assertFalse(inspect(data,True)[0]['passed'])

    def test_different_controller(self):
        data = rows()
        data[-1][2] = 9
        with self.assertRaises(ValueError):
            inspect(data,True)
