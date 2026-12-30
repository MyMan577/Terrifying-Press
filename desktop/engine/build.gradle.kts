// The Android app's AI engine for the Windows app: the same files from android-overrides/, with small stand-ins (shims/) for the
// Android calls they make. `gradle stage` puts everything the app ships into build/stage.
plugins { kotlin("jvm") version "2.4.21" }

val android = file("../../android-overrides")
val fromAndroid = listOf("Accel", "EmbedPlugin", "FastDownload", "LlmNative", "Mem", "MiniTokenizer", "OnnxSeparatorPlugin", "ParakeetNative", "QwenNative",
    "SongCutter", "SoundHear", "SpleeterNative", "SpleeterSeparatorPlugin", "StemBlend", "StemNative", "StemTap", "Throttle", "WhisperNative")

val copied = layout.buildDirectory.dir("android")
val takeAndroid by tasks.registering(Sync::class) {
    from(android) { include(fromAndroid.map { "$it.java" }); into("java") }
    from(android) { include("LiteRtLlm.kt"); into("kotlin") }
    into(copied)
}
kotlin { jvmToolchain(25) }
sourceSets.main {
    java.setSrcDirs(listOf("shims", "host", copied.map { it.dir("java") }))
    kotlin.setSrcDirs(listOf("shims", "host", copied.map { it.dir("java") }, copied.map { it.dir("kotlin") }))
}
tasks.compileJava { dependsOn(takeAndroid); options.encoding = "UTF-8"; options.compilerArgs.add("-Xlint:-options") }
tasks.compileKotlin { dependsOn(takeAndroid) }

dependencies {
    implementation("com.microsoft.onnxruntime:onnxruntime:1.22.0")
    implementation("com.google.ai.edge.litertlm:litertlm-jvm:0.20.1")
    implementation("org.json:json:20250517")
}
tasks.jar { archiveFileName = "engine.jar" }
// The two AI libraries carry their native code for every system, and Windows debug files of 350 MB: -Pwindows keeps what Windows runs.
val slim by tasks.registering(Sync::class) {
    from(configurations.runtimeClasspath.map { it.filter { f -> !Regex("(onnxruntime|litertlm-jvm)-.*").matches(f.name) } })
    into(layout.buildDirectory.dir("slim"))
}
val slimJars = listOf("onnxruntime", "litertlm-jvm").map { lib ->
    tasks.register<Zip>("slim-$lib") {
        from(provider { zipTree(configurations.runtimeClasspath.get().first { it.name.startsWith("$lib-") }) })
        exclude("**/linux-*/**", "**/osx-*/**", "**/darwin-*/**", "**/*.pdb")
        archiveFileName = "$lib.jar"; destinationDirectory = layout.buildDirectory.dir("slim-libs")
    }
}
val stage by tasks.registering(Sync::class) {
    if (project.hasProperty("windows")) from(tasks.jar, slim, slimJars) else from(tasks.jar, configurations.runtimeClasspath)
    into(layout.buildDirectory.dir("stage"))
}
