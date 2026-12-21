package expo.modules.core
class ModuleRegistry(private vararg val modules: Any) {
    fun <T> getModule(type: Class<T>): T = type.cast(modules.single { type.isInstance(it) })
}
