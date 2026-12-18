package com.arenaclub.mobile
import android.content.Intent
import org.json.JSONObject

object BuildConfig { const val DEBUG=false }
object R { object style { const val BootTheme=0 } }

object Launch {
    @JvmStatic fun options(activity:MainActivity,locale:Boolean):ByteArray {
        val intent=Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val key="flagOverrides"
        if(locale){
            val flags=JSONObject().put("tolgee-localization",true).toString()
            intent.putExtra(key,android.util.Base64.encodeToString(flags.toByteArray(),android.util.Base64.NO_WRAP))
        }
        intent.putExtra("unrecognized","discard")
        activity.intent=intent
        val options=activity.hostDelegate().getLaunchOptions()
        check(if(locale) options?.keySet()==setOf(key) else options==null)
        val props=JSONObject()
        if(locale)props.put(key,checkNotNull(options?.getString(key)))
        val name=activity.mainComponentName
        System.err.println("source MainActivity.getLaunchOptions $name "+props.length())
        return JSONObject().put("name",name).put("props",props).toString().toByteArray()
    }
}
