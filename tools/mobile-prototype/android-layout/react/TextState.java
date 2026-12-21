import com.facebook.react.common.mapbuffer.MapBuffer;
import com.facebook.react.common.mapbuffer.WritableMapBuffer;
import com.facebook.react.views.text.TextAttributeProps;
import com.facebook.react.views.text.TextLayoutManager;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * A paragraph as React Native's C++ text code hands it to React Android: the attributed string
 * and paragraph attributes in map buffers, which TextLayoutManager measures and draws from.
 * This stands in for that C++ conversion only; a span takes its parent's attributes, then its own.
 */
final class TextState {
  final WritableMapBuffer string=new WritableMapBuffer();
  final WritableMapBuffer paragraph=new WritableMapBuffer();
  private final WritableMapBuffer fragments=new WritableMapBuffer();
  private final StringBuilder text=new StringBuilder();
  private int count;

  private static final String[] STRINGS={"fontFamily","fontWeight","fontStyle","textAlign","textDecorationLine","textTransform"};
  private static final int[] STRING_KEYS={TextAttributeProps.TA_KEY_FONT_FAMILY,TextAttributeProps.TA_KEY_FONT_WEIGHT,
      TextAttributeProps.TA_KEY_FONT_STYLE,TextAttributeProps.TA_KEY_ALIGNMENT,TextAttributeProps.TA_KEY_TEXT_DECORATION_LINE,
      TextAttributeProps.TA_KEY_TEXT_TRANSFORM};
  private static final String[] NUMBERS={"fontSize","lineHeight","letterSpacing","opacity"};
  private static final int[] NUMBER_KEYS={TextAttributeProps.TA_KEY_FONT_SIZE,TextAttributeProps.TA_KEY_LINE_HEIGHT,
      TextAttributeProps.TA_KEY_LETTER_SPACING,TextAttributeProps.TA_KEY_OPACITY};

  private static WritableMapBuffer attributes(JSONObject props)throws JSONException {
    var buffer=new WritableMapBuffer();
    for(int i=0;i<STRINGS.length;i++)if(props.has(STRINGS[i]))buffer.put(STRING_KEYS[i],props.get(STRINGS[i]).toString());
    for(int i=0;i<NUMBERS.length;i++)if(props.has(NUMBERS[i]))buffer.put(NUMBER_KEYS[i],props.getDouble(NUMBERS[i]));
    if(props.has("color"))buffer.put(TextAttributeProps.TA_KEY_FOREGROUND_COLOR,props.getInt("color"));
    if(props.has("allowFontScaling"))buffer.put(TextAttributeProps.TA_KEY_ALLOW_FONT_SCALING,props.getBoolean("allowFontScaling"));
    return buffer;
  }

  private static JSONObject inherit(JSONObject parent,JSONObject own)throws JSONException {
    var merged=new JSONObject(parent.toString());
    for(String key:own.keySet())merged.put(key,own.get(key));
    return merged;
  }

  private void spans(JSONArray children,JSONObject props,int tag)throws JSONException {
    for(int i=0;i<children.length();i++){
      JSONArray child=children.getJSONArray(i);
      if(child.getString(0).equals("RCTRawText")){
        String part=child.getJSONObject(2).getString("text");
        text.append(part);
        fragments.put(count++,new WritableMapBuffer().put(TextLayoutManager.FR_KEY_STRING,part)
            .put(TextLayoutManager.FR_KEY_REACT_TAG,tag).put(TextLayoutManager.FR_KEY_TEXT_ATTRIBUTES,attributes(props)));
      }else if(child.getString(0).equals("RCTVirtualText"))
        spans(child.getJSONArray(3),inherit(props,child.getJSONObject(2)),child.getInt(1));
      else throw new IllegalArgumentException("No text peer for "+child.getString(0)+" inside Text");
    }
  }

  TextState(JSONArray node)throws JSONException {
    // React's C++ text starts from its default size, 14.
    JSONObject props=inherit(new JSONObject().put("fontSize",14),node.getJSONObject(2));
    spans(node.getJSONArray(3),props,node.getInt(1));
    string.put(TextLayoutManager.AS_KEY_HASH,text.toString().hashCode()^props.toString().hashCode());
    string.put(TextLayoutManager.AS_KEY_STRING,text.toString());
    string.put(TextLayoutManager.AS_KEY_FRAGMENTS,fragments);
    string.put(TextLayoutManager.AS_KEY_BASE_ATTRIBUTES,attributes(props));
    paragraph.put(TextLayoutManager.PA_KEY_MAX_NUMBER_OF_LINES,props.optInt("numberOfLines",0));
    paragraph.put(TextLayoutManager.PA_KEY_ELLIPSIZE_MODE,props.optString("ellipsizeMode","tail"));
    paragraph.put(TextLayoutManager.PA_KEY_TEXT_BREAK_STRATEGY,props.optString("textBreakStrategy","highQuality"));
    paragraph.put(TextLayoutManager.PA_KEY_ADJUST_FONT_SIZE_TO_FIT,props.optBoolean("adjustsFontSizeToFit",false));
    paragraph.put(TextLayoutManager.PA_KEY_INCLUDE_FONT_PADDING,props.optBoolean("includeFontPadding",true));
    paragraph.put(TextLayoutManager.PA_KEY_HYPHENATION_FREQUENCY,props.optString("android_hyphenationFrequency","none"));
    // React's C++ paragraph sends both sizes always, unset as NaN.
    paragraph.put(TextLayoutManager.PA_KEY_MINIMUM_FONT_SIZE,props.optDouble("minimumFontSize",Double.NaN));
    paragraph.put(TextLayoutManager.PA_KEY_MAXIMUM_FONT_SIZE,props.optDouble("maximumFontSize",Double.NaN));
  }

  /** What ReactTextViewManager reads from a paragraph's state. */
  MapBuffer state(){
    return new WritableMapBuffer().put(0,(MapBuffer)string).put(1,(MapBuffer)paragraph);
  }
}
