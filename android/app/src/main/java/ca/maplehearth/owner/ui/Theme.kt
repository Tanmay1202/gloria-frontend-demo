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
    val White = Color(0xFFFFFFFF)
    val Background = Color(0xFFF6F7F9)
    val IconCircleBg = Color(0xFFF1F2F4)
    val Ink = Color(0xFF1F2428)
    val Muted = Color(0xFF767D84)
    val Divider = Color(0xFFEAECEF)

    val GloriaOrange = Color(0xFFF58220)
    val GloriaOrangeSoft = Color(0xFFFFF4EB)
    val GloriaGreen = Color(0xFF57C15D)
    val GloriaGreenBg = Color(0xFFEBF7ED)
    val GloriaRed = Color(0xFFEF5350)
    val GloriaRedBg = Color(0xFFFEEFEF)
    val GloriaBlue = Color(0xFF2F80ED)
    val CharcoalPill = Color(0xFF2D3238)
}

private val LightColors = lightColorScheme(
    primary = AppColors.GloriaOrange,
    onPrimary = Color.White,
    secondary = AppColors.GloriaGreen,
    onSecondary = Color.White,
    background = AppColors.White,
    onBackground = AppColors.Ink,
    surface = AppColors.White,
    onSurface = AppColors.Ink,
    surfaceVariant = AppColors.Background,
    onSurfaceVariant = AppColors.Muted,
    outline = AppColors.Divider,
    error = AppColors.GloriaRed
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
