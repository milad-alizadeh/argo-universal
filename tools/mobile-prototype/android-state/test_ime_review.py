"""Fault injection into a pair of deterministic Android insets callback traces."""
import unittest
from ime_review import validate


class InsetTest(unittest.TestCase):
    def setUp(self):
        self.rows=[]
        self.callbacks=[]
        self.pixels={}
        for opening in (True,False):
            name='show' if opening else 'hide'
            start,end=(0,606) if opening else (606,0)
            self.callbacks.append(f'source IME.start {start} {end}')
            if not opening:
                self.callbacks.append('source IME consumed Back')
            for i in range(19):
                ns=i*16_666_667
                fraction=min(ns/285_000_000,1)
                inset=round(start+(end-start)*fraction)
                self.callbacks.append(f'source IME.progress {i} {fraction} {inset} {ns}')
                phase=f"{name}-{i}-"+('end' if i==18 else 'progress')
                y=1424-max(0,inset-48)
                tree={'imeMotion':['imeMotion',phase],'keyboardInset':['keyboardInset',str(inset)],
                      'button.connect':['button','Connect','',y],
                      'input.code':['input','Code','' if opening else '482',192,'focused']}
                self.pixels[phase]=y
                self.rows.append(dict(command={'op':'imeStep' if i else 'tap' if opening else 'hardwareBack'},
                                      reply=dict(tree=tree,handled=True,defaultInvoked=False)))
            self.callbacks.append(f'source IME.end {end}')

    def review(self):
        return validate(self.rows,self.callbacks,self.pixels.__getitem__)

    def test_valid(self):
        self.assertEqual(len(self.review()),10)

    def test_skipped_tick(self):
        self.callbacks[4]+='0'
        self.assertRaisesRegex(ValueError,'discontinuous',self.review)

    def test_changed_pixel(self):
        self.pixels['show-5-progress']+=1
        self.assertRaisesRegex(ValueError,'render and semantics',self.review)

    def test_missing_end(self):
        self.callbacks.pop()
        self.assertRaisesRegex(ValueError,'callback count',self.review)

    def test_back_cleared_code(self):
        self.rows[-1]['reply']['tree']['input.code'][2]=''
        self.assertRaisesRegex(ValueError,'lost input',self.review)
