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
     * Seeds the flag for hardware already known to be slow (see
     * `DeviceBudget`), so a 2 GB phone starts light instead of spending its
     * first second missing frames to find out.
     */
    fun seed(reduced: Boolean) {
        this.reduced = reduced
    }

    /** Set by the host's watchdog; there is no reason for anything else to. */
    fun setReduced(value: Boolean) {
        reduced = value
    }
}
