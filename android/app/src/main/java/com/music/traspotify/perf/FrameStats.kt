package com.music.traspotify.perf

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * The frames per second this app is actually drawing, as the FPS readout in the
 * corner of the screen shows them.
 *
 * Filled in by [FrameWatchdog] — the same `Choreographer` loop that decides when
 * to shed effects — so what the readout says and what the app reacts to are one
 * measurement, not two that could disagree.
 *
 * The numbers are a rolling second, not a lifetime average: a phone that
 * scrolls at 120 and stutters once on a page change should read what the finger
 * feels, not a mean that hides the stutter. [jankPercent] is the share of that
 * second's frames that overran their vsync, and [worstMs] the longest one.
 */
object FrameStats {

    /** Frames drawn in the last second. 0 until the first second has passed. */
    var fps: Int by mutableStateOf(0)
        internal set

    /** Share of the last second's frames that missed their vsync, 0..100. */
    var jankPercent: Int by mutableStateOf(0)
        internal set

    /** The longest frame in the last second, in milliseconds. */
    var worstMs: Float by mutableStateOf(0f)
        internal set

    /** True while `FrameBudget` has the cheap paths on — drawn as an amber dot. */
    var reduced by mutableStateOf(false)
        internal set

    /** True once the second tier is on too — drawn as a red dot. */
    var severe by mutableStateOf(false)
        internal set

    fun publish(fps: Int, jankPercent: Int, worstMs: Float, reduced: Boolean, severe: Boolean) {
        this.fps = fps
        this.jankPercent = jankPercent
        this.worstMs = worstMs
        this.reduced = reduced
        this.severe = severe
    }

    /** Called when the loop stops, so a backgrounded app does not show a stale number. */
    fun reset() = publish(0, 0, 0f, reduced, severe)
}
