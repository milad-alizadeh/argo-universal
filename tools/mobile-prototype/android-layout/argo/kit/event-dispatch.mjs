import { nativeSource } from './native-source.mjs';

const events = '../src/private/webapis/dom/events/';

const flags = {
  '../../../featureflags/ReactNativeFeatureFlags': {
    enableNativeEventTargetEventDispatching: () => true,
    enableImperativeEvents: () => false,
    enableImperativeEvents_DEPRECATED: () => false,
  },
};

/*
 * A host instance as React Native's event code needs it: an EventTarget that knows its parent and
 * its committed props. React Native's own element reads both from its C++ shadow tree.
 */
function elementClass({ EventTarget, internals, mounted, instanceOf }) {
  const {
    EVENT_TARGET_GET_THE_PARENT_KEY: parentKey,
    EVENT_TARGET_GET_DECLARATIVE_LISTENER_KEY: listenerKey,
  } = internals.target;

  const { getBubbledPropName, getCapturedPropName } = internals.event;

  return class HostElement extends EventTarget {
    constructor(instance) {
      super();
      Object.assign(this, instance);
    }

    [parentKey]() {
      const parent = mounted(this.tag)?.parent;

      return parent ? instanceOf(parent.handle) : null;
    }

    [listenerKey](event, isCapture) {
      const name = isCapture
        ? getCapturedPropName(event)
        : getBubbledPropName(event);

      const handler = mounted(this.tag)?.props[name];

      return typeof handler === 'function' ? handler : null;
    }

    contains(other) {
      for (let node = mounted(other.tag); node; node = node.parent)
        if (node.tag === this.tag) return true;

      return false;
    }
  };
}

/*
 * React Native's own event dispatch, its release default: capture, bubble and the responder
 * system over EventTarget, with events that are never pooled. `instanceOf` gives a fiber's host
 * instance, which the renderer makes when first asked.
 */
export function eventDispatch({ registry, manager, mounted, instanceOf }) {
  const loaded = new Map();
  const source = (file) => nativeSource(events + file, flags, loaded);

  const HostElement = elementClass({
    EventTarget: source('EventTarget.js').default,
    internals: {
      event: source('internals/EventInternals.js'),
      target: source('internals/EventTargetInternals.js'),
    },
    mounted,
    instanceOf,
  });

  const { default: dispatchNativeEvent } = nativeSource(
    '../src/private/renderer/events/dispatchNativeEvent.js',
    {
      ...flags,
      '../../../../Libraries/Renderer/shims/ReactNativeViewConfigRegistry':
        registry,
      '../../../../Libraries/ReactNative/FabricUIManager': {
        getFabricUIManager: () => manager,
      },
      '../../webapis/dom/nodes/internals/NodeInternals': {
        getCurrentProps: ({ tag }) => mounted(tag)?.props ?? {},
        getNativeElementReference: ({ tag }) => mounted(tag),
      },
      '../../webapis/dom/nodes/ReadOnlyElement': {
        __esModule: true,
        default: HostElement,
      },
    },
    loaded,
  );

  return { HostElement, dispatchNativeEvent };
}
