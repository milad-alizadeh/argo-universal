package expo.modules.core.interfaces
interface InternalModule {
    fun getExportedInterfaces(): List<Class<out Any>>
    fun onCreate(moduleRegistry: expo.modules.core.ModuleRegistry)
}
