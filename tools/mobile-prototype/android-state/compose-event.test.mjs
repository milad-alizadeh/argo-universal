import assert from 'node:assert/strict';
import test from 'node:test';
import { composeEvent } from '../android-layout/argo/kit/compose-event.mjs';

test('a late Expo layout cannot target a screen removed by Back', () => {
  const mounted = new Map([[606, {}]]);
  const line = 'composeEvent 606 onLayoutContent {"width":392}';
  const events = [];
  const emit = (...event) => events.push(event);

  composeEvent(line, mounted, emit);
  mounted.delete(606);
  composeEvent(line, mounted, emit);
  composeEvent(
    'composeEvent 614 onHeaderHeightChange {"headerHeight":56}',
    mounted,
    emit,
  );
  assert.deepEqual(events, [[606, 'topLayoutContent', { width: 392 }]]);
  composeEvent('composeEvent 606 onClick {}', mounted, emit);
  assert.equal(events.length, 1);
  mounted.set(708, {});
  composeEvent('composeEvent 708 onClick {}', mounted, emit);
  assert.deepEqual(events[1], [708, 'topClick', {}]);
});
