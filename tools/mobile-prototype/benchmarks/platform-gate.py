"""A request for iOS must never fall back to a desktop guest or disturb another task."""
import importlib.util
from pathlib import Path
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('switcher',Path(__file__).resolve().parents[1]/'device.py')
switcher=importlib.util.module_from_spec(spec)
spec.loader.exec_module(switcher)
switcher.active='arena'
switcher.tasks.append('arena')
with patch.object(switcher,'activate',side_effect=AssertionError('unexpected launch')), \
     patch.object(switcher,'send',side_effect=AssertionError('unexpected dispatch')), \
     patch.object(switcher,'hide',side_effect=AssertionError('unexpected hide')):
    for op in ('open','openURL','tap','home','screenshot'):
        try:
            switcher.dispatch(op,app='argo',platform='ios')
        except ValueError as error:
            assert str(error).startswith('unsupported iOS runtime')
        else:
            raise AssertionError(op)
        assert switcher.active=='arena' and switcher.tasks==['arena']
print('PASS explicit iOS requests cannot activate a Mac guest or displace the foreground task')
