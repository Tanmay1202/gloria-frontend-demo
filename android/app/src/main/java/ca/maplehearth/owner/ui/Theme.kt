package ca.maplehearth.owner.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object AppColors {
    val Background = Color(0xFFF6F4F0)
    val Surface = Color(0xFFFFFFFF)
    val SurfaceMuted = Color(0xFFF0ECE4)
    val Ink = Color(0xFF161D1A)
    val Muted = Color(0xFF5D6661)
    val Border = Color(0xFFE5DFD5)

    val Maple = Color(0xFFC44D27)
    val MapleLight = Color(0xFFFEF1EC)
    val Pine = Color(0xFF1D6347)
    val PineLight = Color(0xFFECF6F1)
    val Amber = Color(0xFFB45309)
    val AmberLight = Color(0xFFFEF7EC)
    val Indigo = Color(0xFF334155)
    val IndigoLight = Color(0xFFF1F5F9)
    val Danger = Color(0xFFDC2626)
    val DangerLight = Color(0xFFFEF2F2)
}

private val LightColors = lightColorScheme(
    primary = AppColors.Maple,
    onPrimary = Color.White,
    secondary = AppColors.Pine,
    onSecondary = Color.White,
    background = AppColors.Background,
    onBackground = AppColors.Ink,
    surface = AppColors.Surface,
    onSurface = AppColors.Ink,
    surfaceVariant = AppColors.SurfaceMuted,
    onSurfaceVariant = AppColors.Muted,
    outline = AppColors.Border,
    error = AppColors.Danger
)

private val AppTypography = Typography(
    titleLarge = TextStyle(fontSize = 22.sp, fontWeight = FontWeight.Bold, color = AppColors.Ink),
    titleMedium = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = AppColors.Ink),
    bodyMedium = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Normal, color = AppColors.Ink),
    labelMedium = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = AppColors.Muted)
)

@Composable
fun MapleHearthTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LightColors,
        typography = AppTypography,
        content = content
    )
}
