package android.net

class Uri private constructor(private val text: String) {
    companion object {
        fun setting(group: String,key: String) = Uri("content://settings/$group/$key")
        fun parse(text: String): Uri {
            require(text == "argo:///settings/composer")
            return Uri(text)
        }
    }
    fun normalizeScheme() = this
    override fun toString() = text
}
