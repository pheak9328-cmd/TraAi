package com.music.traspotify.perf

import android.os.Handler
import android.os.HandlerThread
import android.view.FrameMetrics
import android.view.Window
import kotlin.math.max
import kotlin.math.roundToInt
import com.music.traspotify.ui.components.FrameBudget

/**
 * Measures the frames this app actually draws: how many per second, how many
 * missed their vsync, and how long the worst of them took.
 *
 * The source is [android.view.Window.OnFrameMetricsAvailableListener], which
 * Android feeds once for every frame the window really rendered. That matters
 * more than it sounds:
 *
 *  - A `Choreographer` loop — the obvious way to write an FPS meter — *asks*
 *    for a frame on every vsync, so it keeps the app from ever going idle and
 *    reports the display's refresh rate rather than what the UI produced. This
 *    listener is told about frames that were drawn, and nothing else.
 *  - Nothing here runs on the main thread. The metrics arrive on this class's
 *    own [HandlerThread], so measuring costs the frame it measures nothing at
 *    all.
 *
 * The second job is the one the UI acts on: when a sustained share of a
 * second's frames overrun their vsync, [FrameBudget] is flipped so the
 * expensive surfaces drop to their cheap paths, and it flips back once the
 * frames fit again. One measurement, one decision, and the readout on screen
 * shows the same number the decision was taken from.
 */
internal class FrameWatchdog {

    private var thread: HandlerThread? = null
    private var handler: Handler? = null
    private var attachedWindow: Window? = null

    // The current one-second bucket.
    private var bucketStartNanos = 0L
    private var framesInBucket = 0
    private var jankyInBucket = 0
    private var worstNanos = 0L

    /** The vsync period, refreshed once a second in case the panel changed mode. */
    private var frameIntervalNanos = 16_666_667.0

    fun attach(window: Window) {
        if (attachedWindow === window && handler != null) return
        detach()

        val handlerThread = HandlerThread("frame-watchdog").apply { start() }
        val bucketHandler = Handler(handlerThread.looper)
        thread = handlerThread
        handler = bucketHandler
        attachedWindow = window
        bucketStartNanos = 0L
        framesInBucket = 0
        jankyInBucket = 0
        worstNanos = 0L

        readFrameInterval(window)
        window.addOnFrameMetricsAvailableListener(listener, bucketHandler)
    }

    fun detach() {
        attachedWindow?.let { window ->
            runCatching { window.removeOnFrameMetricsAvailableListener(listener) }
        }
        attachedWindow = null
        handler = null
        thread?.quitSafely()
        thread = null
        FrameStats.reset()
    }

    private val listener = Window.OnFrameMetricsAvailableListener { window, metrics, dropped ->
        // Wall clock rather than the frame's own vsync timestamp: that metric
        // only exists from API 28, and this app runs back to 26. The frames
        // arrive within microseconds of being drawn, so a second measured from
        // here is a second of drawing.
        val now = System.nanoTime()
        val total = metrics.getMetric(FrameMetrics.TOTAL_DURATION)

        if (bucketStartNanos == 0L) {
            bucketStartNanos = now
            return@OnFrameMetricsAvailableListener
        }

        framesInBucket++
        // Frames Android gave up reporting under load are the very frames this
        // readout exists to show: count them, and count them as missed.
        if (dropped > 0) {
            framesInBucket += dropped
            jankyInBucket += dropped
        }
        if (total > frameIntervalNanos) jankyInBucket++
        if (total > worstNanos) worstNanos = total

        val elapsed = now - bucketStartNanos
        if (elapsed < NANOS_PER_SECOND) return@OnFrameMetricsAvailableListener

        readFrameInterval(window)
        publish(elapsed)
        bucketStartNanos = now
        framesInBucket = 0
        jankyInBucket = 0
        worstNanos = 0L
    }

    private fun publish(elapsedNanos: Long) {
        val drawn = framesInBucket
        // Nothing was drawn for a whole second: the UI is at rest, and the
        // honest number is the rate the panel is running at, not zero. The
        // budget decision is left alone — an idle second is not evidence that
        // the expensive paths are affordable.
        if (drawn == 0) {
            FrameStats.publish(
                fps = (NANOS_PER_SECOND / frameIntervalNanos).roundToInt(),
                jankPercent = 0,
                worstMs = 0f,
                reduced = FrameBudget.reduced,
            )
            return
        }

        val fps = (drawn * NANOS_PER_SECOND / elapsedNanos.toDouble()).roundToInt()
        val jankPercent = (jankyInBucket * 100.0 / drawn).roundToInt()
        FrameStats.publish(
            fps = max(0, fps),
            jankPercent = jankPercent,
            worstMs = (worstNanos / 1_000_000.0).toFloat(),
            reduced = FrameBudget.reduced,
        )

        if (!FrameBudget.reduced) {
            if (jankPercent >= DEGRADE_JANK_PERCENT) FrameBudget.setReduced(true)
        } else if (jankPercent <= RECOVER_JANK_PERCENT) {
            FrameBudget.setReduced(false)
        }
    }

    private fun readFrameInterval(window: Window) {
        val refreshRate = window.decorView.display?.refreshRate ?: 0f
        if (refreshRate > 1f) frameIntervalNanos = NANOS_PER_SECOND / refreshRate
    }

    private companion object {
        const val NANOS_PER_SECOND = 1_000_000_000.0

        /** A second in which this share of frames overran their vsync sheds effects. */
        const val DEGRADE_JANK_PERCENT = 20

        /** A second this clean takes them back. */
        const val RECOVER_JANK_PERCENT = 4
    }
}
