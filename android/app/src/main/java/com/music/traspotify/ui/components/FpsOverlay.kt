package com.music.traspotify.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.music.traspotify.data.settings.AppSettings
import com.music.traspotify.perf.FrameStats

/**
 * The frame rate this app is drawing, in the corner of the screen.
 *
 * Three numbers, all from the last second of real frames (see
 * [com.music.traspotify.perf.FrameWatchdog]):
 *
 *     ● 118 FPS · 2% · 11.4ms
 *
 * — frames per second, the share of them that overran their vsync, and the
 * longest one. The dot says which mode the UI is in: green normally, amber once
 * [FrameBudget] has dropped the expensive paths because frames were being
 * missed. That is the whole point of it being here: a stutter you can see
 * happening is one that can be fixed, and the app now fixes it on its own.
 *
 * Drawn as an overlay on top of everything, never intercepting touches, and
 * only when the setting is on (Settings → Performance, on by default).
 */
@Composable
fun FpsOverlay(modifier: Modifier = Modifier) {
    val enabled by AppSettings.showFps.collectAsStateWithLifecycle()
    if (!enabled) return

    val fps = FrameStats.fps
    val jank = FrameStats.jankPercent
    val worstMs = FrameStats.worstMs
    val reduced = FrameStats.reduced
    val severe = FrameStats.severe

    // Green: everything on. Amber: the cheap paths (tier one). Red: the page is
    // no longer recorded into a layer for the glass to sample (tier two) —
    // the last thing the app gives up to hold its frame rate.
    val dot = when {
        severe -> Color(0xFFFF453A)
        reduced -> Color(0xFFFF9F0A)
        else -> Color(0xFF34C759)
    }
    Row(
        modifier = modifier
            .statusBarsPadding()
            .padding(top = 6.dp, end = 10.dp)
            .background(Color.Black.copy(alpha = 0.55f), RoundedCornerShape(8.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.size(6.dp).background(dot, CircleShape))
        Text(
            text = "${fps} FPS · ${jank}% · ${formatMs(worstMs)}",
            color = Color.White,
            fontSize = 10.sp,
            fontFamily = FontFamily.Monospace,
            maxLines = 1,
        )
    }
}

/** One decimal, and no locale-dependent separator in a HUD. */
private fun formatMs(ms: Float): String {
    val tenths = (ms * 10f).toInt()
    return "${tenths / 10}.${tenths % 10}ms"
}
