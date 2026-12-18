import { root, frame } from './frame.mjs';

function remove(p, c) {
  const index = p.children.indexOf(c);

  if (index >= 0) p.children.splice(index, 1);
}

function append(p, c) {
  remove(p, c);
  p.children.push(c);
}

function insertBefore(p, c, next) {
  remove(p, c);
  p.children.splice(p.children.indexOf(next), 0, c);
}

let priority = 0;

const fail = (e) => {
  console.error(e);
  process.exit(1);
};

const noop = () => {};

function config(React, platform) {
  return {
    supportsMutation: true,
    isPrimaryRenderer: true,
    getRootHostContext: () => platform,
    getChildHostContext: (x) => x,
    getPublicInstance: (x) => x,
    prepareForCommit: noop,
    resetAfterCommit: frame,
    createInstance: (type, props) => ({ type, props, children: [] }),
    createTextInstance: (text) => ({ text }),
    appendInitialChild: append,
    insertBefore,
    insertInContainerBefore: insertBefore,
    appendChild: append,
    appendChildToContainer: append,
    removeChild: remove,
    removeChildFromContainer: remove,
    clearContainer: (p) => (p.children.length = 0),
    finalizeInitialChildren: () => false,
    shouldSetTextContent: () => false,
    commitUpdate: (node, ...args) => (node.props = args[2]),
    commitTextUpdate: (n, o, t) => (n.text = t),
    scheduleTimeout: setTimeout,
    cancelTimeout: clearTimeout,
    noTimeout: -1,
    maySuspendCommit: () => false,
    setCurrentUpdatePriority: (p) => (priority = p),
    getCurrentUpdatePriority: () => priority,
    resolveUpdatePriority: () => priority || 32,
    getInstanceFromNode: noop,
    detachDeletedInstance: noop,
    resolveEventTimeStamp: () => performance.now(),
    resolveEventType: () => null,
    trackSchedulerEvent: noop,
    resetFormInstance: noop,
    bindToConsole: noop,
    HostTransitionContext: React.createContext(null),
    NotPendingTransition: null,
  };
}

export function rendererFor({ reconcile, React, platform }) {
  const renderer = reconcile(config(React, platform));
  const create = React.createElement;

  return function mount(Layout) {
    const tree = renderer.createContainer(
      root,
      1,
      null,
      false,
      null,
      '',
      fail,
      fail,
      fail,
      null,
    );

    renderer.updateContainer(create(Layout), tree, null, noop);
  };
}
