package android.os;

// Layoutlib renames the framework class. Keep guest bytecode unchanged.
public class Build {
  public static final String MANUFACTURER = _Original_Build.MANUFACTURER, MODEL = _Original_Build.MODEL,
      DEVICE = _Original_Build.DEVICE, BRAND = _Original_Build.BRAND, HARDWARE = _Original_Build.HARDWARE,
      FINGERPRINT = _Original_Build.FINGERPRINT, PRODUCT = _Original_Build.PRODUCT, ID = _Original_Build.ID,
      TYPE = _Original_Build.TYPE;
  public static class VERSION_CODES extends _Original_Build.VERSION_CODES {}
  public static class VERSION extends _Original_Build.VERSION {}
}
