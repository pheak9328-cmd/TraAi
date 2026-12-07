package com.music.traspotify.perf

import android.view.Choreographer
import android.view.View
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.music.traspotify.ui.components.FrameBudget

/**
 * Measures the frames this app actually draws and tells the shared UI when it
 * has stopped keeping up — see [FrameBudget].
 *
 * A `Choreographer` callback is the only honest source for this: it is the same
 * vsync clock Compose draws on, so the interval between two callbacks is the
 * interval between two frames, including every frame that was dropped and
 * every animation that ran long. Nothing here reads timers, touches a view or
 * allocates per frame.
 *
 * Two rules keep it from flapping:
 *
 *  - A frame counts as missed when it overruns its vsync by [SLOW_FACTOR]; the
 *    vsync comes from the display, so a 120Hz phone is judged at 8.3ms and a
 *    60Hz one at 16.7ms.
 *  - The decision is re-taken only every [WINDOW] frames, and needs
 *    [DEGRADE_RATIO] of them missed to shed effects and [RECOVER_RATIO] to take
 *    them back. A single stutter during a page transition is not a verdict.
 *
 * Gaps longer than [RESUME_GAP_NANOS] mean the app was away (screen off, another
 * app), not that a frame took a quarter of a second: the window is dropped
 * rather than counted.
 */
internal class FrameWatchdog(private val view: View) : Choreographer.FrameCallback {

    private val choreographer = Choreographer.getInstance()

    private var running = false
    private var lastFrameNanos = 0L
    private var expectedNanos = 16_666_667L
    private var frames = 0
    private var missed = 0

    fun start() {
        if (running) return
        running = true
        lastFrameNanos = 0L
        frames = 0
        missed = 0
        choreographer.postFrameCallback(this)
    }

    fun stop() {
        if (!running) return
        running = false
        choreographer.removeFrameCallback(this)
    }

    override fun doFrame(frameTimeNanos: Long) {
        if (!running) return
        // Re-posted first: the measurement below must never be able to stop the
        // loop, or one bad frame would leave the app unmeasured until restart.
        choreographer.postFrameCallback(this)
        if (!view.isAttachedToWindow) {
            stop()
            return
        }

        val previous = lastFrameNanos
        lastFrameNanos = frameTimeNanos
        if (previous == 0L) return

        val delta = frameTimeNanos - previous
        if (delta > RESUME_GAP_NANOS || delta < 0) {
            frames = 0
            missed = 0
            return
        }

        // The display's own rate, asked every frame because the app requests a
        // different one (see MainActivity.applyPerformanceMode) and the panel
        // may switch modes underneath it.
        view.display?.refreshRate?.takeIf { it > 1f }?.let {
            expectedNanos = (1_000_000_000.0 / it).toLong()
        }

        frames++
        if (delta > expectedNanos * SLOW_FACTOR) missed++
        if (frames < WINDOW) return

        val ratio = missed.toFloat() / frames
        if (!FrameBudget.reduced) {
            if (ratio >= DEGRADE_RATIO) FrameBudget.setReduced(true)
        } else if (ratio <= RECOVER_RATIO) {
            FrameBudget.setReduced(false)
        }
        frames = 0
        missed = 0
    }

    private companion object {
        /** Overrun that counts as a missed frame — 1.35 vsyncs is one drop. */
        const val SLOW_FACTOR = 1.35

        /** Frames per verdict. At 120Hz that is a fifth of a second. */
        const val WINDOW = 24

        /** Share of a window that must be missed before effects are shed. */
        const val DEGRADE_RATIO = 0.25f

        /** Share that must be met before they come back. */
        const val RECOVER_RATIO = 0.05f

        /** A gap this long is the app having been away, not a slow frame. */
        const val RESUME_GAP_NANOS = 200_000_000L
    }
}

/**
 * Runs the watchdog for as long as this composition is on screen.
 *
 * Measuring only while the window is resumed is deliberate: a backgrounded app
 * is not drawing, so its vsyncs say nothing about how it will scroll, and the
 * callbacks would be a wakeup per frame for nothing.
 */
@Composable
internal fun FrameWatchdogHost() {
    val view = LocalView.current
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(view, lifecycleOwner) {
        val watchdog = FrameWatchdog(view)
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> watchdog.start()
                Lifecycle.Event.ON_PAUSE -> watchdog.stop()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
            watchdog.start()
        }
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            watchdog.stop()
        }
    }
}
