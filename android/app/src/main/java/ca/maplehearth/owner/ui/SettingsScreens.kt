package ca.maplehearth.owner.ui

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Assessment
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.RestaurantMenu
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.WebAsset
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ca.maplehearth.owner.audio.ReceiptPrinter
import ca.maplehearth.owner.model.AddonGroupRow
import ca.maplehearth.owner.model.AddonOptionRow
import ca.maplehearth.owner.model.CanadianFormat
import ca.maplehearth.owner.model.MenuItemRow
import ca.maplehearth.owner.service.OrderUiState
import java.time.LocalDate

enum class SettingsSubRoute {
    HUB,
    END_OF_DAY,
    MENU_ITEMS,
    CHOICES_ADDONS,
    AUTO_PRINT,
    PROFILE,
    SCREEN_REDIRECT,
    SOUND_AND_DEVICE,
    ABOUT
}

@Composable
fun SettingsFlowScreen(
    state: OrderUiState,
    subRoute: SettingsSubRoute,
    onNavigate: (SettingsSubRoute) -> Unit,
    onToggleAccepting: (Boolean) -> Unit,
    onLoadEndOfDay: (String?) -> Unit,
    onLoadMenuAndAddons: () -> Unit,
    onToggleMenuItem: (MenuItemRow) -> Unit,
    onToggleAddonGroup: (AddonGroupRow) -> Unit,
    onToggleAddonOption: (AddonOptionRow) -> Unit,
    onToggleAutoRedirect: (Boolean) -> Unit,
    onSelectPrinter: (String) -> Unit,
    onTestRing: () -> Unit,
    onToggleBuiltInBell: (Boolean) -> Unit,
    onSignOut: () -> Unit
) {
    when (subRoute) {
        SettingsSubRoute.HUB -> SettingsHubList(
            state = state,
            onNavigate = onNavigate,
            onToggleAccepting = onToggleAccepting
        )
        SettingsSubRoute.END_OF_DAY -> EndOfDayReportScreen(
            state = state,
            onBack = { onNavigate(SettingsSubRoute.HUB) },
            onLoadDate = onLoadEndOfDay
        )
        SettingsSubRoute.MENU_ITEMS -> MenuItemsManageScreen(
            items = state.menuItems,
            onBack = { onNavigate(SettingsSubRoute.HUB) },
            onLoad = onLoadMenuAndAddons,
            onToggleItem = onToggleMenuItem
        )
        SettingsSubRoute.CHOICES_ADDONS -> ChoicesAddonsManageScreen(
            groups = state.addonGroups,
            options = state.addonOptions,
            onBack = { onNavigate(SettingsSubRoute.HUB) },
            onLoad = onLoadMenuAndAddons,
            onToggleGroup = onToggleAddonGroup,
            onToggleOption = onToggleAddonOption
        )
        SettingsSubRoute.AUTO_PRINT -> AutoPrintScreen(
            state = state,
            onBack = { onNavigate(SettingsSubRoute.HUB) },
            onSelectPrinter = onSelectPrinter
        )
        SettingsSubRoute.PROFILE -> ProfileInfoScreen(
            state = state,
            onBack = { onNavigate(SettingsSubRoute.HUB) }
        )
        SettingsSubRoute.SCREEN_REDIRECT -> ScreenRedirectScreen(
            enabled = state.autoRedirectToAll,
            onBack = { onNavigate(SettingsSubRoute.HUB) },
            onToggle = onToggleAutoRedirect
        )
        SettingsSubRoute.SOUND_AND_DEVICE -> SoundDeviceScreen(
            state = state,
            onBack = { onNavigate(SettingsSubRoute.HUB) },
            onTestRing = onTestRing,
            onToggleBell = onToggleBuiltInBell
        )
        SettingsSubRoute.ABOUT -> AboutAndAccountScreen(
            state = state,
            onBack = { onNavigate(SettingsSubRoute.HUB) },
            onSignOut = onSignOut
        )
    }
}

@Composable
private fun SettingsHubList(
    state: OrderUiState,
    onNavigate: (SettingsSubRoute) -> Unit,
    onToggleAccepting: (Boolean) -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(AppColors.White)
            .verticalScroll(rememberScrollState())
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 16.dp, vertical = 14.dp)
        ) {
            Text(
                text = "Settings",
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
                color = AppColors.Ink
            )
        }
        HorizontalDivider(color = AppColors.Divider)

        // Accepting Orders toggle row
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (state.settings.isAcceptingOrders) "Restaurant is Open" else "Online Orders Paused",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Medium,
                    color = AppColors.Ink
                )
                Text(
                    text = "Synced live with website & Admin Portal",
                    fontSize = 12.sp,
                    color = AppColors.Muted
                )
            }
            Switch(
                checked = state.settings.isAcceptingOrders,
                onCheckedChange = onToggleAccepting,
                colors = SwitchDefaults.colors(
                    checkedThumbColor = Color.White,
                    checkedTrackColor = AppColors.GloriaGreen
                )
            )
        }
        HorizontalDivider(color = AppColors.Divider)

        SettingsRow(Icons.Rounded.Assessment, "End of Day report", "Daily CAD sales & tax breakdown") {
            onNavigate(SettingsSubRoute.END_OF_DAY)
        }
        SettingsRow(Icons.Rounded.RestaurantMenu, "Menu items", "Browse categories & mark out of stock") {
            onNavigate(SettingsSubRoute.MENU_ITEMS)
        }
        SettingsRow(Icons.Rounded.Tune, "Choices & Addons", "Enable or disable add-on groups & options") {
            onNavigate(SettingsSubRoute.CHOICES_ADDONS)
        }
        SettingsRow(Icons.Rounded.Print, "Auto-print orders", state.savedPrinterLabel) {
            onNavigate(SettingsSubRoute.AUTO_PRINT)
        }
        SettingsRow(Icons.Rounded.Storefront, "Profile", state.settings.name) {
            onNavigate(SettingsSubRoute.PROFILE)
        }
        SettingsRow(Icons.Rounded.WebAsset, "Screen redirect", if (state.autoRedirectToAll) "Auto-redirect to All Orders: On" else "Auto-redirect: Off") {
            onNavigate(SettingsSubRoute.SCREEN_REDIRECT)
        }
        SettingsRow(Icons.Rounded.NotificationsActive, "Ring & Sound", "Test alarm ringtone & background battery") {
            onNavigate(SettingsSubRoute.SOUND_AND_DEVICE)
        }
        SettingsRow(Icons.Rounded.Info, "About & Account", state.userEmail ?: "Owner connected") {
            onNavigate(SettingsSubRoute.ABOUT)
        }
    }
}

@Composable
private fun SettingsRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    onClick: () -> Unit
) {
    Column {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onClick)
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = AppColors.Muted,
                modifier = Modifier.size(22.dp)
            )
            Spacer(modifier = Modifier.width(16.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(text = title, fontSize = 16.sp, color = AppColors.Ink)
                Text(text = subtitle, fontSize = 12.sp, color = AppColors.Muted)
            }
            Icon(
                imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                contentDescription = null,
                tint = AppColors.Muted
            )
        }
        HorizontalDivider(color = AppColors.Divider)
    }
}

@Composable
private fun SubScreenTopBar(title: String, onBack: () -> Unit) {
    Surface(color = AppColors.White, shadowElevation = 1.dp) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 4.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = "Back",
                    tint = AppColors.Ink
                )
            }
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = title,
                fontSize = 19.sp,
                fontWeight = FontWeight.Medium,
                color = AppColors.Ink
            )
        }
    }
}

@Composable
private fun EndOfDayReportScreen(
    state: OrderUiState,
    onBack: () -> Unit,
    onLoadDate: (String?) -> Unit
) {
    val context = LocalContext.current
    var selectedDate by remember { mutableStateOf(LocalDate.now()) }

    LaunchedEffect(selectedDate) {
        onLoadDate(selectedDate.toString())
    }

    val report = state.endOfDayReport

    Scaffold(
        containerColor = AppColors.Background,
        topBar = { SubScreenTopBar("End of Day report", onBack) },
        bottomBar = {
            Surface(color = AppColors.White, shadowElevation = 4.dp) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.End
                ) {
                    IconButton(onClick = {
                        val act = context as? Activity
                        if (act != null) ReceiptPrinter.printEndOfDay(act, report, state.settings)
                    }) {
                        Icon(
                            imageVector = Icons.Rounded.Print,
                            contentDescription = "Print End of Day report",
                            tint = AppColors.Muted
                        )
                    }
                }
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
        ) {
            // Date Switcher Header matching screenshot 03.42.09 (1)
            Surface(color = AppColors.IconCircleBg, modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    IconButton(onClick = { selectedDate = selectedDate.minusDays(1) }) {
                        Icon(Icons.Rounded.ChevronLeft, contentDescription = "Previous day", tint = AppColors.Muted)
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            text = CanadianFormat.formatShortDate(selectedDate.toString()),
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Medium,
                            color = AppColors.Ink
                        )
                        Text(
                            text = "${selectedDate} - ${if (state.settings.isAcceptingOrders) "Restaurant still open" else "Orders paused"}",
                            fontSize = 12.sp,
                            color = AppColors.Muted
                        )
                    }
                    IconButton(
                        onClick = {
                            if (selectedDate.isBefore(LocalDate.now())) {
                                selectedDate = selectedDate.plusDays(1)
                            }
                        }
                    ) {
                        Icon(Icons.Rounded.ChevronRight, contentDescription = "Next day", tint = AppColors.Muted)
                    }
                }
            }

            if (state.eodLoading) {
                Box(modifier = Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = AppColors.GloriaOrange)
                }
            } else {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    Text(
                        text = "Sales performance",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Medium,
                        color = AppColors.Ink
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        ReportMetricCard(
                            title = "Sales (CAD)",
                            value = CanadianFormat.formatPlainAmount(report.salesCents),
                            sub = null,
                            modifier = Modifier.weight(1f)
                        )
                        ReportMetricCard(
                            title = "Online orders",
                            value = "${report.orderCount}",
                            sub = null,
                            modifier = Modifier.weight(1f)
                        )
                    }

                    Text(
                        text = "Sales breakdown",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Medium,
                        color = AppColors.Ink
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        ReportMetricCard(
                            title = "Sub-Totals (CAD)",
                            value = CanadianFormat.formatPlainAmount(report.subtotalCents),
                            sub = "with ${CanadianFormat.formatPlainAmount(report.taxCents)} Tax (${state.settings.taxLabel})",
                            modifier = Modifier.weight(1f)
                        )
                        ReportMetricCard(
                            title = "Delivery fees (CAD)",
                            value = CanadianFormat.formatPlainAmount(report.deliveryFeesCents),
                            sub = "with 0.00 Tax (included)",
                            modifier = Modifier.weight(1f)
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        ReportMetricCard(
                            title = "Cash / Card (CAD)",
                            value = "${CanadianFormat.formatPlainAmount(report.cashCents)} / ${CanadianFormat.formatPlainAmount(report.cardCents)}",
                            sub = "Pickup ${report.pickupCount} · Dine-In ${report.dineInCount}",
                            modifier = Modifier.weight(1f)
                        )
                        ReportMetricCard(
                            title = "Tips & Other (CAD)",
                            value = "0.00",
                            sub = "with 0.00 Tax (included)",
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ReportMetricCard(
    title: String,
    value: String,
    sub: String?,
    modifier: Modifier = Modifier
) {
    Surface(
        color = AppColors.White,
        shape = RoundedCornerShape(6.dp),
        border = BorderStroke(1.dp, AppColors.Divider),
        modifier = modifier
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(text = title, fontSize = 13.sp, color = AppColors.Muted)
            Text(text = value, fontSize = 22.sp, fontWeight = FontWeight.Medium, color = AppColors.Ink)
            if (!sub.isNullOrBlank()) {
                Text(text = sub, fontSize = 11.sp, color = AppColors.Muted)
            }
        }
    }
}

@Composable
private fun MenuItemsManageScreen(
    items: List<MenuItemRow>,
    onBack: () -> Unit,
    onLoad: () -> Unit,
    onToggleItem: (MenuItemRow) -> Unit
) {
    var selectedCategory by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { onLoad() }

    val categories = remember(items) { items.map { it.category }.distinct() }

    Scaffold(
        containerColor = AppColors.White,
        topBar = {
            SubScreenTopBar(
                title = selectedCategory ?: "Menu items",
                onBack = {
                    if (selectedCategory != null) selectedCategory = null else onBack()
                }
            )
        }
    ) { padding ->
        if (selectedCategory == null) {
            LazyColumn(modifier = Modifier.fillMaxSize().padding(padding)) {
                item {
                    Text(
                        text = "CATEGORIES",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = AppColors.Muted,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)
                    )
                }
                items(categories) { cat ->
                    Column {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { selectedCategory = cat }
                                .padding(horizontal = 16.dp, vertical = 16.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(text = cat, fontSize = 17.sp, color = AppColors.Ink)
                            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = null, tint = AppColors.Muted)
                        }
                        HorizontalDivider(color = AppColors.Divider)
                    }
                }
            }
        } else {
            val catItems = items.filter { it.category == selectedCategory }
            LazyColumn(modifier = Modifier.fillMaxSize().padding(padding)) {
                items(catItems, key = { it.id }) { item ->
                    Column {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                                Text(text = item.name, fontSize = 16.sp, fontWeight = FontWeight.Medium, color = AppColors.Ink)
                                Text(
                                    text = "${CanadianFormat.formatCad(item.priceCents)} · ${if (item.isAvailable) "In stock" else "Out of stock"}",
                                    fontSize = 12.sp,
                                    color = if (item.isAvailable) AppColors.Muted else AppColors.GloriaRed
                                )
                            }
                            Switch(
                                checked = item.isAvailable,
                                onCheckedChange = { onToggleItem(item) },
                                colors = SwitchDefaults.colors(
                                    checkedThumbColor = Color.White,
                                    checkedTrackColor = AppColors.GloriaGreen
                                )
                            )
                        }
                        HorizontalDivider(color = AppColors.Divider)
                    }
                }
            }
        }
    }
}

@Composable
private fun ChoicesAddonsManageScreen(
    groups: List<AddonGroupRow>,
    options: List<AddonOptionRow>,
    onBack: () -> Unit,
    onLoad: () -> Unit,
    onToggleGroup: (AddonGroupRow) -> Unit,
    onToggleOption: (AddonOptionRow) -> Unit
) {
    var selectedGroup by remember { mutableStateOf<AddonGroupRow?>(null) }
    LaunchedEffect(Unit) { onLoad() }

    Scaffold(
        containerColor = AppColors.White,
        topBar = {
            SubScreenTopBar(
                title = selectedGroup?.name ?: "Choices & Addons",
                onBack = {
                    if (selectedGroup != null) selectedGroup = null else onBack()
                }
            )
        }
    ) { padding ->
        if (selectedGroup == null) {
            LazyColumn(modifier = Modifier.fillMaxSize().padding(padding)) {
                item {
                    Text(
                        text = "GROUPS",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = AppColors.Muted,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)
                    )
                }
                items(groups, key = { it.id }) { g ->
                    Column {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { selectedGroup = g }
                                .padding(horizontal = 16.dp, vertical = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(text = g.name, fontSize = 16.sp, color = AppColors.Ink, modifier = Modifier.weight(1f))
                            Switch(
                                checked = g.isAvailable,
                                onCheckedChange = { onToggleGroup(g) },
                                colors = SwitchDefaults.colors(
                                    checkedThumbColor = Color.White,
                                    checkedTrackColor = AppColors.GloriaGreen
                                )
                            )
                        }
                        HorizontalDivider(color = AppColors.Divider)
                    }
                }
            }
        } else {
            val groupOpts = options.filter { it.groupId == selectedGroup!!.id }
            LazyColumn(modifier = Modifier.fillMaxSize().padding(padding)) {
                items(groupOpts, key = { it.id }) { opt ->
                    Column {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(text = opt.name, fontSize = 16.sp, color = AppColors.Ink)
                                Text(
                                    text = if (opt.priceCents > 0) "+${CanadianFormat.formatCad(opt.priceCents)}" else "Included",
                                    fontSize = 12.sp,
                                    color = AppColors.Muted
                                )
                            }
                            Switch(
                                checked = opt.isAvailable,
                                onCheckedChange = { onToggleOption(opt) },
                                colors = SwitchDefaults.colors(
                                    checkedThumbColor = Color.White,
                                    checkedTrackColor = AppColors.GloriaGreen
                                )
                            )
                        }
                        HorizontalDivider(color = AppColors.Divider)
                    }
                }
            }
        }
    }
}

@Composable
private fun AutoPrintScreen(
    state: OrderUiState,
    onBack: () -> Unit,
    onSelectPrinter: (String) -> Unit
) {
    val printers = listOf("EPSON TM-m30 (Bluetooth)", "System / Android Print Service")
    Scaffold(
        containerColor = AppColors.White,
        topBar = { SubScreenTopBar("Auto-print orders", onBack) }
    ) { padding ->
        Column(modifier = Modifier.fillMaxSize().padding(padding)) {
            Text(
                text = "SELECT",
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = AppColors.Muted,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)
            )
            HorizontalDivider(color = AppColors.Divider)
            printers.forEach { label ->
                val active = state.savedPrinterLabel == label
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onSelectPrinter(label) }
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column {
                        Text(text = label, fontSize = 16.sp, color = AppColors.Ink)
                        Text(
                            text = if (label.contains("Bluetooth")) "Bluetooth Thermal 80mm" else "Android PrintManager",
                            fontSize = 12.sp,
                            color = AppColors.Muted
                        )
                    }
                    if (active) {
                        Text("SELECTED", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = AppColors.GloriaGreen)
                    }
                }
                HorizontalDivider(color = AppColors.Divider)
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onSelectPrinter("System / Android Print Service") }
                    .padding(horizontal = 16.dp, vertical = 16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Rounded.Add, contentDescription = null, tint = AppColors.Ink, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(10.dp))
                Text("USE ANDROID SYSTEM / BLUETOOTH PRINTER", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = AppColors.Ink)
            }
        }
    }
}

@Composable
private fun ProfileInfoScreen(state: OrderUiState, onBack: () -> Unit) {
    Scaffold(
        containerColor = AppColors.White,
        topBar = { SubScreenTopBar("Profile", onBack) }
    ) { padding ->
        Column(modifier = Modifier.fillMaxSize().padding(padding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(text = state.settings.name, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = AppColors.Ink)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Icon(Icons.Rounded.Call, contentDescription = null, tint = AppColors.Muted, modifier = Modifier.size(18.dp))
                Text(text = state.settings.phone, fontSize = 15.sp, color = AppColors.Ink)
            }
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Icon(Icons.Rounded.LocationOn, contentDescription = null, tint = AppColors.Muted, modifier = Modifier.size(18.dp))
                Text(text = state.settings.address, fontSize = 15.sp, color = AppColors.Ink)
            }
            HorizontalDivider(color = AppColors.Divider)
            Text(
                text = "Account details can only be modified via the web Admin Portal.",
                fontSize = 14.sp,
                color = AppColors.Muted
            )
        }
    }
}

@Composable
private fun ScreenRedirectScreen(
    enabled: Boolean,
    onBack: () -> Unit,
    onToggle: (Boolean) -> Unit
) {
    Scaffold(
        containerColor = AppColors.White,
        topBar = { SubScreenTopBar("Screen redirect", onBack) }
    ) { padding ->
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(padding)
                .padding(horizontal = 16.dp, vertical = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f).padding(end = 16.dp)) {
                Text(
                    text = "Auto-redirect to \"All Orders\"",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Medium,
                    color = AppColors.Ink
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "Once you accept an order you will be automatically redirected to the \"All Orders\" list view",
                    fontSize = 13.sp,
                    color = AppColors.Muted
                )
            }
            Switch(
                checked = enabled,
                onCheckedChange = onToggle,
                colors = SwitchDefaults.colors(
                    checkedThumbColor = Color.White,
                    checkedTrackColor = AppColors.GloriaGreen
                )
            )
        }
    }
}

@Composable
private fun SoundDeviceScreen(
    state: OrderUiState,
    onBack: () -> Unit,
    onTestRing: () -> Unit,
    onToggleBell: (Boolean) -> Unit
) {
    val context = LocalContext.current
    val pm = remember { context.getSystemService(android.content.Context.POWER_SERVICE) as PowerManager }
    val ignoringBattery = remember { pm.isIgnoringBatteryOptimizations(context.packageName) }

    Scaffold(
        containerColor = AppColors.White,
        topBar = { SubScreenTopBar("Ring & Sound", onBack) }
    ) { padding ->
        Column(modifier = Modifier.fillMaxSize().padding(padding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                    Text("Built-in Counter Bell Chime", fontSize = 15.sp, fontWeight = FontWeight.Medium, color = AppColors.Ink)
                    Text(
                        text = if (state.useBuiltInBell) "Using synthesized counter bell" else "Using device ringtone with bell fallback",
                        fontSize = 12.sp,
                        color = AppColors.Muted
                    )
                }
                Switch(
                    checked = state.useBuiltInBell,
                    onCheckedChange = onToggleBell,
                    colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = AppColors.GloriaGreen)
                )
            }

            Button(
                onClick = onTestRing,
                colors = ButtonDefaults.buttonColors(containerColor = AppColors.GloriaOrange),
                shape = RoundedCornerShape(8.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.AutoMirrored.Rounded.VolumeUp, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text("Test Order Ring Volume", fontWeight = FontWeight.Bold)
            }

            if (!ignoringBattery) {
                OutlinedButton(
                    onClick = {
                        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                            data = Uri.parse("package:${context.packageName}")
                        }
                        context.startActivity(intent)
                    },
                    shape = RoundedCornerShape(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Allow Unrestricted Background", color = AppColors.Ink)
                }
            }
        }
    }
}

@Composable
private fun AboutAndAccountScreen(
    state: OrderUiState,
    onBack: () -> Unit,
    onSignOut: () -> Unit
) {
    Scaffold(
        containerColor = AppColors.White,
        topBar = { SubScreenTopBar("About", onBack) }
    ) { padding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(padding).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Text(
                text = "${state.settings.name} · Custom Order Receiver",
                fontSize = 19.sp,
                fontWeight = FontWeight.Bold,
                color = AppColors.GloriaOrange
            )
            Text(
                text = "VERSION: NATIVE 2.0.0 | SUPABASE REALTIME (CA-CENTRAL-1)",
                fontSize = 12.sp,
                color = AppColors.Muted
            )
            HorizontalDivider(color = AppColors.Divider)
            Text(
                text = "Connected account: ${state.userEmail ?: "owner@maplehearth.ca"}",
                fontSize = 14.sp,
                color = AppColors.Ink
            )
            OutlinedButton(
                onClick = onSignOut,
                border = BorderStroke(1.dp, AppColors.GloriaRed.copy(alpha = 0.5f)),
                shape = RoundedCornerShape(8.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = null, tint = AppColors.GloriaRed, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text("SIGN OUT", color = AppColors.GloriaRed, fontWeight = FontWeight.Bold)
            }
        }
    }
}
