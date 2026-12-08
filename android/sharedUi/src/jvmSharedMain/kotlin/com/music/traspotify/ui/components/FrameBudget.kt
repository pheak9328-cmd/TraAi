package com.music.traspotify.ui.components

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * Whether the UI is currently drawing frames it cannot afford.
 *
 * The expensive surfaces in this app — a live Haze blur under the mini player,
 * the nav bar and every frosted panel, a drifting mesh behind the player — are
 * each cheap on a flagship and each a dropped frame on a phone whose GPU has
 * nothing left to give. Which of the two a device is cannot be decided from its
 * model name: the same chipset drops frames under a thick theme and holds 120Hz
 * with a flat one, and throttling turns one into the other mid-session.
 *
 * So it is measured instead. The Android host runs a
 * [com.music.traspotify.perf.FrameWatchdog] over the frames it actually draws
 * and flips this on when a sustained share of them overrun their vsync, then
 * off again once they are comfortably inside it. Consumers stay declarative —
 * read it, scale something expensive down — and nothing here knows what a
 * Choreographer is, so the desktop and iOS targets simply leave it false.
 *
 * Entering the reduced state changes what the app draws, never what it says:
 * the blur is sampled at a coarser resolution and the mesh stops drifting, and
 * both go back the moment the frames do.
 */
object FrameBudget {

    /** True while frames are being missed and the cheap paths should be taken. */
    var reduced: Boolean by mutableStateOf(false)
        internal set

    /**
     * The second tier: frames are still being missed after [reduced] had
     * everything cheap, so the surfaces that cost a whole extra draw pass go
     * too — the page stops being recorded into a layer for the glass to sample
     * (see `AppSettings.reduceDynamicBlur`) and the mesh's blur is cut again.
     *
     * This is the tier a phone that cannot hold 60Hz at all ends up in, and it
     * is deliberately not a setting: it is what the app does when the numbers
     * say it has to.
     */
    var severe: Boolean by mutableStateOf(false)
        internal set

    /**
     * Seeds the flag for hardware already known to be slow (see
     * `DeviceBudget`), so a 2 GB phone starts light instead of spending its
     * first second missing frames to find out.
     */
    fun seed(reduced: Boolean) {
        this.reduced = reduced
        if (!reduced) severe = false
    }

    /** Set by the host's watchdog; there is no reason for anything else to. */
    fun setReduced(value: Boolean) {
        reduced = value
        if (!value) severe = false
    }

    /** Set by the host's watchdog once [reduced] was not enough. */
    fun setSevere(value: Boolean) {
        severe = value
        if (value) reduced = true
    }
}
