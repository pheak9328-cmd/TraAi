package com.music.bitchord.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Monitor
import androidx.compose.material.icons.rounded.Smartphone
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.music.bitchord.R
import com.music.bitchord.ui.haptics.Haptic
import com.music.bitchord.ui.haptics.rememberHaptics

/**
 * The one button that swaps the phone and desktop frames, docked at the
 * bottom of the screen in both — above the mini player and the tab bar on a
 * phone, above the mini player alone in the desktop frame, where the tabs
 * have moved to the left edge (see [DesktopSidebar]).
 *
 * Its label is the frame a tap would move *to*, not the one it is in:
 * "Desktop" while the phone frame is up, "Phone" while the desktop frame is.
 * One button, one tap, no dialog — the window turns landscape on the way into
 * the desktop frame and back to the sensor's choice on the way out, and the
 * choice is remembered (see `AppSettings.desktopMode`).
 */
@Composable
fun LayoutModeToggle(
    desktopMode: Boolean,
    onToggle: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val haptics = rememberHaptics()
    val label = stringResource(
        if (desktopMode) R.string.layout_mode_phone else R.string.layout_mode_desktop,
    )
    val icon = if (desktopMode) Icons.Rounded.Smartphone else Icons.Rounded.Monitor
    val shape = RoundedCornerShape(percent = 50)
    Row(
        modifier = modifier
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(width = 1.dp, color = MaterialTheme.colorScheme.outline, shape = shape)
            .clickable {
                haptics.play(Haptic.Select)
                onToggle()
            }
            .padding(horizontal = 14.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(15.dp),
        )
        Spacer(Modifier.width(6.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
        )
    }
}

/**
 * What the toggle adds to the bottom bars' height, for the pages' content
 * padding to clear: the pill itself plus the gap under it.
 */
val LAYOUT_TOGGLE_ALLOWANCE = 36.dp
