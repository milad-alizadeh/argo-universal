package android.view;

/** The offscreen host owns the viewport. Layoutlib has no system relayout pass. */
public final class WindowBounds {
  private WindowBounds() {}

  public static void focus(ViewGroup root, boolean focused) {
    if (root.hasWindowFocus() == focused) return;
    AttachInfo_Accessor.setHasWindowFocus(root, focused);
    // Layoutlib already dispatches to ViewGroups in setHasWindowFocus.
    root.getViewTreeObserver().dispatchOnWindowFocusChange(focused);
  }

  /**
   * A phone is in touch mode. Layoutlib starts in keyboard mode, which draws focus highlights.
   * Compose reads the mode before its view is attached, so it is also told of the change.
   */
  public static void touchMode(ViewGroup root) {
    root.mAttachInfo.mInTouchMode = true;
    root.getViewTreeObserver().dispatchOnTouchModeChanged(true);
    // Entering touch mode drops the focus that keyboard mode gave on attach, not one a text field asked for.
    View focused = root.findFocus();
    if (focused != null && !focused.onCheckIsTextEditor()) focused.clearFocus();
  }

  /**
   * A phone's window service adds a window in touch mode. Layoutlib has no such service, and a
   * window added out of it would focus its first view in its first layout.
   */
  public static void addedInTouchMode() {
    for (var window : WindowManagerGlobal.getInstance().mRoots) window.mAddedTouchMode = true;
  }

  /** The topmost window shown over the given one, such as a Dialog's, or null. */
  public static ViewGroup above(ViewGroup root) {
    var roots = WindowManagerGlobal.getInstance().mRoots;
    for (int i = roots.size() - 1; i >= 0; i--) {
      View view = roots.get(i).getView();
      if (view == root) return null;
      if (view instanceof ViewGroup group && view.getVisibility() == View.VISIBLE) return group;
    }
    return null;
  }

  /** The system bars over the window's edges, as the window manager reports them to the view under its decor. */
  public static void insets(ViewGroup content, int statusBar, int navigationBar) {
    insets(content,statusBar,navigationBar,0);
  }

  public static void insets(ViewGroup content,int statusBar,int navigationBar,int ime) {
    content.dispatchApplyWindowInsets(snapshot(statusBar,navigationBar,ime));
  }

  public static WindowInsets snapshot(int statusBar,int navigationBar,int ime) {
    return new WindowInsets.Builder()
        .setInsets(WindowInsets.Type.ime(), android.graphics.Insets.of(0,0,0,ime))
        .setVisible(WindowInsets.Type.ime(),ime>0)
        .setInsets(WindowInsets.Type.statusBars(), android.graphics.Insets.of(0, statusBar, 0, 0))
        .setInsets(WindowInsets.Type.navigationBars(), android.graphics.Insets.of(0, 0, 0, navigationBar))
        .build();
  }

  public static void observeInsets(View host,WindowInsetsAnimation.Callback callback) {
    if (host.getListenerInfo().mWindowInsetsAnimationCallback!=null)
      throw new IllegalStateException("Window already observes animations");
    host.setWindowInsetsAnimationCallback(callback);
  }

  public static void detach(ViewGroup root) {
    root.dispatchDetachedFromWindow();
  }

  public static void apply(ViewGroup root) {
    ViewRootImpl owner = (ViewRootImpl) root.getParent();
    if (root.getWidth() <= 0 || root.getHeight() <= 0) {
      throw new IllegalStateException("Empty Android viewport");
    }
    owner.mWidth = root.getWidth();
    owner.mHeight = root.getHeight();
  }
}
