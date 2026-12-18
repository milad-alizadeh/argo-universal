"""No CLI, simulator or host state required."""
import unittest
from unittest.mock import patch
import stock_ui as ui


def fresh():
    return dict(selected=ui.STOCK_ONLY, control='agent', streaming=True,
                phase=dict(kind='failed',step='build',runName=None),
                devices=[dict(udid=ui.STOCK_ONLY,booted=True,use=dict(
                    kind='leased',current=True,checkout=ui.CHECKOUT,project='argo-universal'))])


class Guard(unittest.TestCase):
    def test_os_only(self):
        ui.check_status(fresh(),ui.STOCK_ONLY)

    def test_mismatches(self):
        for obj,values in [
            ('root',dict(control='person',streaming=False,selected=ui.ORIGINAL)),
            ('phase',dict(kind='starting',step='boot',runName='expo')),
            ('device',dict(booted=False)),
            ('use',dict(current=False,kind='available',checkout='another',project='another')),
        ]:
            for key,val in values.items():
                s=fresh()
                d=s['devices'][0]
                dict(root=s,phase=s['phase'],device=d,use=d['use'])[obj][key]=val
                with self.subTest(key=key),self.assertRaises(RuntimeError):
                    ui.check_status(s,ui.STOCK_ONLY)

    def test_guard_rechecks_ownership(self):
        changed=dict(fresh(),control='person')
        for run,lease,final in [('ready',ui.STOCK_ONLY,fresh()),('stopped',ui.ORIGINAL,fresh()),
                                ('stopped',ui.STOCK_ONLY,changed)]:
            replies=[fresh(),dict(configurations=[dict(status=run)]),dict(udid=lease),final]
            with patch.object(ui,'operation',side_effect=replies),self.assertRaises(RuntimeError):
                ui.guard(ui.STOCK_ONLY)


if __name__=='__main__':
    unittest.main()
