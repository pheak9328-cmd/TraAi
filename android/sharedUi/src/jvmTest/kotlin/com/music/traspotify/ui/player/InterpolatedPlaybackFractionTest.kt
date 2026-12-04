package com.music.traspotify.ui.player

import org.junit.Assert.assertEquals
import org.junit.Test

class InterpolatedPlaybackFractionTest {
    @Test
    fun `advances smoothly between player samples`() {
        val halfSecondLater = interpolatedPlaybackFraction(
            positionMs = 10_000L,
            sampledAtNanos = 1_000_000_000L,
            nowNanos = 1_500_000_000L,
            durationMs = 100_000L,
            isPlaying = true,
        )

        assertEquals(0.105f, halfSecondLater, 0.000001f)
    }

    @Test
    fun `paused playhead does not advance`() {
        val paused = interpolatedPlaybackFraction(
            positionMs = 10_000L,
            sampledAtNanos = 1_000_000_000L,
            nowNanos = 2_000_000_000L,
            durationMs = 100_000L,
            isPlaying = false,
        )

        assertEquals(0.1f, paused, 0.000001f)
    }

    @Test
    fun `extrapolation is bounded and cannot pass track end`() {
        val capped = interpolatedPlaybackFraction(
            positionMs = 10_000L,
            sampledAtNanos = 1_000_000_000L,
            nowNanos = 9_000_000_000L,
            durationMs = 10_500L,
            isPlaying = true,
        )

        assertEquals(1f, capped, 0f)
    }
}
