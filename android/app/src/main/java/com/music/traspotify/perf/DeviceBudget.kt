package com.music.traspotify.perf

import android.app.ActivityManager
import android.content.Context
import android.os.PowerManager

/**
 * What this phone can afford to draw.
 *
 * The UI has two paths for every expensive surface — a live one (Haze sampling
 * the backdrop every frame, drifting mesh gradients, glass refraction) and a
 * cheap one that looks the same standing still. Until now the choice was a
 * setting the listener had to find, and the defaults were picked for a flagship:
 * [com.music.traspotify.data.settings.AppSettings.highPerformanceMode] starts
 * on, which *forces* the live paths on even where they cannot hold a frame.
 *
 * A 2 GB phone from 2019 therefore started on the most expensive settings this
 * app has and had to be told otherwise. This is the answer it should have had
 * on its own: the cheap paths are the *defaults* on hardware that cannot keep
 * up, and every one of them is still a switch away in Settings.
 *
 * Measured once, off the main thread's critical path — two binder-free reads.
 */
object DeviceBudget {

    /** True on hardware that should start on the light paths. */
    var isLight: Boolean = false
        private set

    /** Total RAM below this is where the live blur paths start dropping frames. */
    private const val LIGHT_TOTAL_RAM_BYTES = 3_500_000_000L

    /** Called from [com.music.traspotify.data.settings.AppSettings.init]. */
    fun measure(context: Context) {
        if (measured) return
        measured = true
        isLight = runCatching {
            val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
            val lowRam = activityManager?.isLowRamDevice == true
            val totalRam = ActivityManager.MemoryInfo().let { info ->
                activityManager?.getMemoryInfo(info)
                info.totalMem
            }
            val smallRam = totalRam in 1..LIGHT_TOTAL_RAM_BYTES
            // A battery saver phone has already had its GPU clock capped; asking
            // it to blur a live backdrop every frame is asking for dropped frames.
            val saving = powerManager?.isPowerSaveMode == true
            lowRam || smallRam || saving
        }.getOrDefault(false)
    }

    private var measured = false
}
