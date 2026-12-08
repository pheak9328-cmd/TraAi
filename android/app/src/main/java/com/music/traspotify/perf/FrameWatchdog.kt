package com.music.traspotify.perf

import android.os.Handler
import android.os.HandlerThread
import android.view.FrameMetrics
import android.view.Window
import kotlin.math.roundToInt
import com.music.traspotify.ui.components.FrameBudget

/**
 * Measures the frames this app actually draws: how fast they arrive, how many
 * are late, and how long the worst of them took.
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
 *    own [HandlerThread], so measuring costs the frame it measures nothing.
 *
 * ## The rate is measured between frames, not counted per second
 *
 * Counting frames in a second reports the wrong number for an app that only
 * draws when something changes: a screen that sits still for half a second and
 * then scrolls draws 30 frames and reads as "30 FPS" while every one of them
 * arrived on time. What the eye sees is the *interval* between consecutive
 * frames, so that is what is measured: the mean gap between frames that are
 * touching (< [IDLE_GAP_NANOS]), which is 16.7ms on a healthy 60Hz screen no
 * matter how many of them there were. A screen that draws nothing at all for a
 * second reads as the panel's own rate.
 *
 * A frame is late when the gap before it exceeded [LATE_FACTOR] vsyncs — one
 * dropped frame at 60Hz — or when the frame itself took longer than a vsync.
 *
 * ## Two tiers
 *
 * A second with [DEGRADE_JANK_PERCENT] of its frames late turns on
 * [FrameBudget.reduced] (cheaper blur, still mesh). If [SEVERE_AFTER_SECONDS]
 * consecutive seconds are still that late, [FrameBudget.severe] takes the
 * surfaces that cost a whole extra draw pass as well. Both come back, one tier
 * at a time, once the frames fit again.
 */
internal class FrameWatchdog {

    private var thread: HandlerThread? = null
    private var handler: Handler? = null
    private var attachedWindow: Window? = null

    // The current one-second bucket.
    private var bucketStartNanos = 0L
    private var previousFrameNanos = 0L
    private var framesInBucket = 0
    private var lateInBucket = 0
    private var worstNanos = 0L
    private var gapSumNanos = 0L
    private var gapsInBucket = 0
    private var lateStreak = 0
    private var cleanStreak = 0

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
        resetBucket(0L, 0L)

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
            previousFrameNanos = now
            return@OnFrameMetricsAvailableListener
        }

        framesInBucket++
        if (total > worstNanos) worstNanos = total

        val gap = now - previousFrameNanos
        previousFrameNanos = now
        // A gap longer than this is the app having been idle, not a slow frame:
        // there is no interval to average and nothing was missed.
        if (gap in 1..IDLE_GAP_NANOS) {
            gapSumNanos += gap
            gapsInBucket++
            if (gap > frameIntervalNanos * LATE_FACTOR || total > frameIntervalNanos) lateInBucket++
        } else if (gap > IDLE_GAP_NANOS) {
            // Straight out of an idle stretch: the first frame after it is new
            // work, not a late one.
            framesInBucket = framesInBucket.coerceAtLeast(1)
        }
        // Frames Android declined to report under load are exactly the frames
        // this exists to show.
        if (dropped > 0) {
            framesInBucket += dropped
            lateInBucket += dropped
        }

        val elapsed = now - bucketStartNanos
        if (elapsed < NANOS_PER_SECOND) return@OnFrameMetricsAvailableListener

        readFrameInterval(window)
        publish(elapsed)
        resetBucket(now, now)
    }

    private fun resetBucket(bucketStart: Long, previousFrame: Long) {
        bucketStartNanos = bucketStart
        previousFrameNanos = previousFrame
        framesInBucket = 0
        lateInBucket = 0
        worstNanos = 0L
        gapSumNanos = 0L
        gapsInBucket = 0
    }

    private fun publish(elapsedNanos: Long) {
        val refreshFps = (NANOS_PER_SECOND / frameIntervalNanos).roundToInt()

        // Nothing was drawn all second: the UI is at rest, and the honest
        // number is the rate the panel runs at. The tier decision is left
        // alone — an idle second is not evidence that the expensive paths are
        // affordable.
        if (gapsInBucket == 0) {
            FrameStats.publish(refreshFps, 0, 0f, FrameBudget.reduced, FrameBudget.severe)
            return
        }

        val meanGap = gapSumNanos.toDouble() / gapsInBucket
        val fps = if (meanGap <= 0.0) refreshFps else (NANOS_PER_SECOND / meanGap).roundToInt()
        val jankPercent = (lateInBucket * 100.0 / gapsInBucket).roundToInt()

        applyTiers(jankPercent)

        FrameStats.publish(
            fps = fps.coerceIn(0, refreshFps),
            jankPercent = jankPercent,
            worstMs = (worstNanos / 1_000_000.0).toFloat(),
            reduced = FrameBudget.reduced,
            severe = FrameBudget.severe,
        )
    }

    /**
     * One decision per second, with the two streaks that keep it from flapping:
     * a bad second steps the UI down a tier after a few in a row, a good one
     * steps it back up after a few of those.
     */
    private fun applyTiers(jankPercent: Int) {
        if (jankPercent >= DEGRADE_JANK_PERCENT) {
            lateStreak++
            cleanStreak = 0
            if (!FrameBudget.reduced) {
                FrameBudget.setReduced(true)
            } else if (!FrameBudget.severe && lateStreak >= SEVERE_AFTER_SECONDS) {
                FrameBudget.setSevere(true)
            }
        } else if (jankPercent <= RECOVER_JANK_PERCENT) {
            cleanStreak++
            lateStreak = 0
            if (cleanStreak >= RECOVER_AFTER_SECONDS) {
                when {
                    FrameBudget.severe -> FrameBudget.setSevere(false)
                    FrameBudget.reduced -> FrameBudget.setReduced(false)
                }
                cleanStreak = 0
            }
        } else {
            // In between: hold, but do not let a streak carry over.
            lateStreak = 0
            cleanStreak = 0
        }
    }

    private fun readFrameInterval(window: Window) {
        val refreshRate = window.decorView.display?.refreshRate ?: 0f
        if (refreshRate > 1f) frameIntervalNanos = NANOS_PER_SECOND / refreshRate
    }

    private companion object {
        const val NANOS_PER_SECOND = 1_000_000_000.0

        /** Below this a frame's gap is one dropped frame, not an idle stretch. */
        const val LATE_FACTOR = 1.35

        /** Gaps longer than this mean the app was idle, not drawing slowly. */
        const val IDLE_GAP_NANOS = 100_000_000L

        /** A second this late sheds effects. */
        const val DEGRADE_JANK_PERCENT = 20

        /** This many such seconds in a row takes the second tier too. */
        const val SEVERE_AFTER_SECONDS = 3

        /** A second this clean gives a tier back… */
        const val RECOVER_JANK_PERCENT = 5

        /** …after this many of them in a row. */
        const val RECOVER_AFTER_SECONDS = 3
    }
}
