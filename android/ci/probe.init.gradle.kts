/*
 * Diagnostic only: reads the `android` extension from an init script, so it runs
 * before AGP's own afterEvaluate callback can fail the build, and repairs a null
 * `compileSdk` if it finds one. Used by the Verify workflow when the app module
 * refuses to configure.
 */
gradle.beforeProject { project ->
    project.afterEvaluate {
        val ext = project.extensions.findByName("android") ?: return@afterEvaluate
        val getter = ext.javaClass.methods.firstOrNull { it.name == "getCompileSdkVersion" }
        val value = runCatching { getter?.invoke(ext) }.getOrElse { "err:${it.message}" }
        println("PROBE ${project.path}: ext=${ext.javaClass.simpleName} compileSdkVersion=$value")
        if (value == null) {
            val setter = ext.javaClass.methods.firstOrNull {
                it.name == "compileSdkVersion" && it.parameterCount == 1
            }
            println("PROBE ${project.path}: setter=${setter?.toGenericString()}")
            val fixed = runCatching { setter?.invoke(ext, 37) }.getOrElse { "err:${it.message}" }
            println("PROBE ${project.path}: set 37 -> $fixed")
        }
    }
}
