package ca.maplehearth.owner.ui

import android.app.Activity
import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DoneAll
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.LocalShipping
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.NotificationsOff
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.ShoppingBag
import androidx.compose.material.icons.rounded.TableRestaurant
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ca.maplehearth.owner.audio.ReceiptPrinter
import ca.maplehearth.owner.model.AddonGroupRow
import ca.maplehearth.owner.model.AddonOptionRow
import ca.maplehearth.owner.model.CanadianFormat
import ca.maplehearth.owner.model.ConnectionState
import ca.maplehearth.owner.model.GloriaOrderTab
import ca.maplehearth.owner.model.MenuItemRow
import ca.maplehearth.owner.model.RestaurantOrder
import ca.maplehearth.owner.service.OrderUiState
import kotlinx.coroutines.delay

@Composable
fun OrderDashboardScreen(
    state: OrderUiState,
    onAcceptOrder: (orderId: String, minutes: Int) -> Unit,
    onMarkReady: (orderId: String) -> Unit,
    onCompleteOrder: (orderId: String) -> Unit,
    onDeclineOrder: (orderId: String, reason: String) -> Unit,
    onMarkPrinted: (orderId: String) -> Unit,
    onPrintBluetoothOrder: (RestaurantOrder, (Result<Unit>) -> Unit) -> Unit,
    onPrintBluetoothTest: ((Result<Unit>) -> Unit) -> Unit,
    onMuteRinging: () -> Unit,
    onTestRing: () -> Unit,
    onToggleAcceptingOrders: (Boolean) -> Unit,
    onToggleBuiltInBell: (Boolean) -> Unit,
    onToggleAutoRedirect: (Boolean) -> Unit,
    onToggleAutoPrintOnAccept: (Boolean) -> Unit,
    onSelectPrinter: (label: String, macAddress: String?) -> Unit,
    onLoadEndOfDay: (String?) -> Unit,
    onLoadMenuAndAddons: () -> Unit,
    onToggleMenuItem: (MenuItemRow) -> Unit,
    onSaveMenuItem: (id: String?, category: String, name: String, desc: String, priceCents: Int, groupIds: List<String>) -> Unit,
    onDeleteMenuItem: (String) -> Unit,
    onToggleAddonGroup: (AddonGroupRow) -> Unit,
    onCreateAddonGroup: (name: String, type: String) -> Unit,
    onDeleteAddonGroup: (String) -> Unit,
    onToggleAddonOption: (AddonOptionRow) -> Unit,
    onCreateAddonOption: (groupId: String, name: String, priceCents: Int) -> Unit,
    onDeleteAddonOption: (String) -> Unit,
    onRefreshNow: () -> Unit,
    onDismissError: () -> Unit,
    onSignOut: () -> Unit
) {
    val context = LocalContext.current
    var bottomNavIndex by remember { mutableIntStateOf(0) }
    var settingsSubRoute by remember { mutableStateOf(SettingsSubRoute.HUB) }
    var selectedTab by remember { mutableStateOf(GloriaOrderTab.ALL) }
    var openedOrderId by remember { mutableStateOf<String?>(null) }
    var lastAutoOpenedPendingId by remember { mutableStateOf<String?>(null) }
    var showOverflowMenu by remember { mutableStateOf(false) }

    fun triggerPrintForOrder(order: RestaurantOrder) {
        if (state.selectedPrinterAddress != null) {
            onPrintBluetoothOrder(order) { }
        } else {
            val act = context as? Activity
            if (act != null) {
                ReceiptPrinter.printOrder(act, order, state.settings)
                if (!order.isPrinted) onMarkPrinted(order.id)
            }
        }
    }

    val newestPending = remember(state.orders) {
        state.orders.firstOrNull { it.status == "pending" }
    }
    LaunchedEffect(newestPending?.id, state.isRinging) {
        if (state.isRinging && newestPending != null && newestPending.id != lastAutoOpenedPendingId) {
            lastAutoOpenedPendingId = newestPending.id
            openedOrderId = newestPending.id
            bottomNavIndex = 0
        }
    }

    val openedOrder = remember(openedOrderId, state.orders) {
        openedOrderId?.let { id -> state.orders.find { it.id == id } }
    }

    if (openedOrder != null) {
        OrderDetailScreen(
            order = openedOrder,
            settings = state.settings,
            isBusy = openedOrder.id in state.actionInFlightIds,
            isRinging = state.isRinging,
            onBack = { openedOrderId = null },
            onAccept = { mins ->
                onAcceptOrder(openedOrder.id, mins)
                if (state.autoPrintOnAccept) {
                    triggerPrintForOrder(openedOrder)
                }
                if (state.autoRedirectToAll) {
                    selectedTab = GloriaOrderTab.ALL
                    openedOrderId = null
                }
            },
            onDecline = { reason ->
                onDeclineOrder(openedOrder.id, reason)
                openedOrderId = null
            },
            onMarkReady = { onMarkReady(openedOrder.id) },
            onComplete = {
                onCompleteOrder(openedOrder.id)
                openedOrderId = null
            },
            onPrint = { triggerPrintForOrder(openedOrder) },
            onMuteRing = onMuteRinging
        )
        return
    }

    if (bottomNavIndex == 1 && settingsSubRoute != SettingsSubRoute.HUB) {
        SettingsFlowScreen(
            state = state,
            subRoute = settingsSubRoute,
            onNavigate = { settingsSubRoute = it },
            onToggleAccepting = onToggleAcceptingOrders,
            onLoadEndOfDay = onLoadEndOfDay,
            onLoadMenuAndAddons = onLoadMenuAndAddons,
            onToggleMenuItem = onToggleMenuItem,
            onSaveMenuItem = onSaveMenuItem,
            onDeleteMenuItem = onDeleteMenuItem,
            onToggleAddonGroup = onToggleAddonGroup,
            onCreateAddonGroup = onCreateAddonGroup,
            onDeleteAddonGroup = onDeleteAddonGroup,
            onToggleAddonOption = onToggleAddonOption,
            onCreateAddonOption = onCreateAddonOption,
            onDeleteAddonOption = onDeleteAddonOption,
            onToggleAutoRedirect = onToggleAutoRedirect,
            onToggleAutoPrintOnAccept = onToggleAutoPrintOnAccept,
            onSelectPrinter = onSelectPrinter,
            onTestBluetoothPrint = onPrintBluetoothTest,
            onTestRing = onTestRing,
            onToggleBuiltInBell = onToggleBuiltInBell,
            onSignOut = onSignOut
        )
        return
    }

    var tick by remember { mutableIntStateOf(0) }
    LaunchedEffect(state.orders) {
        while (state.orders.any { it.status == "pending" }) {
            delay(1000L)
            tick++
        }
    }

    val displayedOrders = remember(state.orders, selectedTab) {
        when (selectedTab) {
            GloriaOrderTab.ALL -> state.orders
            GloriaOrderTab.IN_PROGRESS -> state.orders.filter {
                it.status == "pending" || it.status == "preparing"
            }
            GloriaOrderTab.READY -> state.orders.filter { it.status == "ready" }
        }
    }

    val todayOrders = remember(displayedOrders, state.settings.timezone) {
        displayedOrders.filter { CanadianFormat.isToday(it.createdAt, state.settings.timezone) }
    }
    val earlierOrders = remember(displayedOrders, state.settings.timezone) {
        displayedOrders.filterNot { CanadianFormat.isToday(it.createdAt, state.settings.timezone) }
    }

    Scaffold(
        containerColor = AppColors.White,
        bottomBar = {
            Surface(color = AppColors.White, shadowElevation = 6.dp) {
                Column(modifier = Modifier.navigationBarsPadding()) {
                    HorizontalDivider(color = AppColors.Divider)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(56.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(56.dp)
                                .clickable { bottomNavIndex = 0 },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ReceiptLong,
                                contentDescription = "Orders",
                                tint = if (bottomNavIndex == 0) AppColors.GloriaOrange else AppColors.Muted.copy(alpha = 0.6f),
                                modifier = Modifier.size(26.dp)
                            )
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(56.dp)
                                .clickable {
                                    settingsSubRoute = SettingsSubRoute.HUB
                                    bottomNavIndex = 1
                                },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Settings,
                                contentDescription = "Settings",
                                tint = if (bottomNavIndex == 1) AppColors.GloriaOrange else AppColors.Muted.copy(alpha = 0.6f),
                                modifier = Modifier.size(26.dp)
                            )
                        }
                    }
                }
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            if (bottomNavIndex == 1) {
                SettingsFlowScreen(
                    state = state,
                    subRoute = SettingsSubRoute.HUB,
                    onNavigate = { settingsSubRoute = it },
                    onToggleAccepting = onToggleAcceptingOrders,
                    onLoadEndOfDay = onLoadEndOfDay,
                    onLoadMenuAndAddons = onLoadMenuAndAddons,
                    onToggleMenuItem = onToggleMenuItem,
                    onSaveMenuItem = onSaveMenuItem,
                    onDeleteMenuItem = onDeleteMenuItem,
                    onToggleAddonGroup = onToggleAddonGroup,
                    onCreateAddonGroup = onCreateAddonGroup,
                    onDeleteAddonGroup = onDeleteAddonGroup,
                    onToggleAddonOption = onToggleAddonOption,
                    onCreateAddonOption = onCreateAddonOption,
                    onDeleteAddonOption = onDeleteAddonOption,
                    onToggleAutoRedirect = onToggleAutoRedirect,
                    onToggleAutoPrintOnAccept = onToggleAutoPrintOnAccept,
                    onSelectPrinter = onSelectPrinter,
                    onTestBluetoothPrint = onPrintBluetoothTest,
                    onTestRing = onTestRing,
                    onToggleBuiltInBell = onToggleBuiltInBell,
                    onSignOut = onSignOut
                )
            } else {
                Column(modifier = Modifier.fillMaxSize()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .statusBarsPadding()
                            .padding(start = 16.dp, end = 4.dp, top = 10.dp, bottom = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Orders",
                            fontSize = 22.sp,
                            fontWeight = FontWeight.Medium,
                            color = AppColors.Ink
                        )

                        Row(verticalAlignment = Alignment.CenterVertically) {
                            val dotColor = when {
                                !state.settings.isAcceptingOrders -> AppColors.GloriaRed
                                state.connectionState == ConnectionState.LIVE -> AppColors.GloriaGreen
                                state.connectionState == ConnectionState.DISCONNECTED -> AppColors.GloriaRed
                                else -> AppColors.GloriaOrange
                            }
                            Box(
                                modifier = Modifier
                                    .size(10.dp)
                                    .clip(CircleShape)
                                    .background(dotColor)
                                    .clickable { onToggleAcceptingOrders(!state.settings.isAcceptingOrders) }
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Box {
                                IconButton(onClick = { showOverflowMenu = true }) {
                                    Icon(
                                        imageVector = Icons.Rounded.MoreVert,
                                        contentDescription = "Menu",
                                        tint = AppColors.Ink
                                    )
                                }
                                DropdownMenu(
                                    expanded = showOverflowMenu,
                                    onDismissRequest = { showOverflowMenu = false }
                                ) {
                                    DropdownMenuItem(
                                        text = {
                                            Text(
                                                if (state.settings.isAcceptingOrders) "Pause Online Orders" else "Resume Online Orders"
                                            )
                                        },
                                        onClick = {
                                            showOverflowMenu = false
                                            onToggleAcceptingOrders(!state.settings.isAcceptingOrders)
                                        }
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Test Ring Sound") },
                                        onClick = {
                                            showOverflowMenu = false
                                            onTestRing()
                                        }
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Sync Orders Now") },
                                        onClick = {
                                            showOverflowMenu = false
                                            onRefreshNow()
                                        }
                                    )
                                }
                            }
                        }
                    }

                    Row(modifier = Modifier.fillMaxWidth()) {
                        GloriaOrderTab.entries.forEach { tab ->
                            val selected = selectedTab == tab
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clickable { selectedTab = tab },
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Text(
                                    text = tab.label,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = if (selected) AppColors.GloriaOrange else AppColors.Muted,
                                    modifier = Modifier.padding(vertical = 12.dp)
                                )
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(2.5.dp)
                                        .background(if (selected) AppColors.GloriaOrange else AppColors.Divider)
                                )
                            }
                        }
                    }

                    AnimatedVisibility(visible = state.isRinging) {
                        Surface(
                            color = AppColors.GloriaOrangeSoft,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.NotificationsActive,
                                        contentDescription = null,
                                        tint = AppColors.GloriaOrange,
                                        modifier = Modifier.size(20.dp)
                                    )
                                    Text(
                                        text = "New incoming order ringing — tap to Accept",
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = AppColors.Ink
                                    )
                                }
                                TextButton(onClick = onMuteRinging) {
                                    Icon(
                                        imageVector = Icons.Rounded.NotificationsOff,
                                        contentDescription = null,
                                        tint = AppColors.GloriaOrange,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Mute", color = AppColors.GloriaOrange, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }

                    AnimatedVisibility(visible = !state.errorBanner.isNullOrBlank()) {
                        Surface(color = AppColors.GloriaRedBg, modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = state.errorBanner.orEmpty(),
                                    fontSize = 12.sp,
                                    color = AppColors.GloriaRed,
                                    modifier = Modifier.weight(1f)
                                )
                                TextButton(onClick = onDismissError) {
                                    Text("Dismiss", fontSize = 12.sp, color = AppColors.GloriaRed)
                                }
                            }
                        }
                    }

                    if (displayedOrders.isEmpty()) {
                        Box(
                            modifier = Modifier.fillMaxSize().padding(32.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(
                                    text = "No orders in ${selectedTab.label}",
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = AppColors.Ink
                                )
                                Text(
                                    text = "New orders ring automatically as soon as placed.",
                                    fontSize = 13.sp,
                                    color = AppColors.Muted
                                )
                            }
                        }
                    } else {
                        LazyColumn(modifier = Modifier.fillMaxSize()) {
                            if (todayOrders.isNotEmpty()) {
                                item { SectionHeader("TODAY") }
                                items(todayOrders, key = { it.id }) { order ->
                                    GloriaOrderRow(
                                        order = order,
                                        countdownTick = tick,
                                        onClick = { openedOrderId = order.id }
                                    )
                                }
                            }
                            if (earlierOrders.isNotEmpty()) {
                                item { SectionHeader("EARLIER") }
                                items(earlierOrders, key = { it.id }) { order ->
                                    GloriaOrderRow(
                                        order = order,
                                        countdownTick = tick,
                                        onClick = { openedOrderId = order.id }
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionHeader(title: String) {
    Text(
        text = title,
        fontSize = 12.sp,
        fontWeight = FontWeight.SemiBold,
        color = AppColors.Muted,
        modifier = Modifier
            .fillMaxWidth()
            .background(AppColors.Background)
            .padding(horizontal = 16.dp, vertical = 8.dp)
    )
}

@Composable
private fun GloriaOrderRow(
    order: RestaurantOrder,
    countdownTick: Int,
    onClick: () -> Unit
) {
    val isPending = order.status == "pending"
    val countdown = remember(countdownTick, order.createdAt) {
        CanadianFormat.formatCountdownMmSs(order.createdAt, 4)
    }

    Column(modifier = Modifier.fillMaxWidth().clickable(onClick = onClick)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(if (isPending) AppColors.GloriaOrangeSoft.copy(alpha = 0.45f) else AppColors.White)
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(contentAlignment = Alignment.BottomCenter) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(AppColors.IconCircleBg),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = when (order.orderType) {
                            "dine_in" -> Icons.Rounded.TableRestaurant
                            "delivery" -> Icons.Rounded.LocalShipping
                            else -> Icons.Rounded.ShoppingBag
                        },
                        contentDescription = null,
                        tint = AppColors.CharcoalPill,
                        modifier = Modifier.size(21.dp)
                    )
                }
                if (isPending) {
                    Surface(
                        color = AppColors.White,
                        shape = RoundedCornerShape(4.dp),
                        shadowElevation = 1.dp,
                        modifier = Modifier.offset(y = 6.dp)
                    ) {
                        Text(
                            text = countdown,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                            color = AppColors.Ink,
                            modifier = Modifier.padding(horizontal = 4.dp, vertical = 1.dp)
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.width(16.dp))

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = order.customerName,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Normal,
                    color = AppColors.Ink
                )
                Spacer(modifier = Modifier.height(3.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    when (order.status) {
                        "pending" -> {
                            Text(
                                text = "Incoming — Tap to Accept",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = AppColors.GloriaOrange
                            )
                        }
                        "preparing" -> {
                            Icon(
                                imageVector = if (order.isPrinted) Icons.Rounded.DoneAll else Icons.Rounded.Check,
                                contentDescription = null,
                                tint = AppColors.GloriaGreen,
                                modifier = Modifier.size(16.dp)
                            )
                            Text(
                                text = if (order.isPrinted) "Accepted & printed" else "Accepted",
                                fontSize = 13.sp,
                                color = AppColors.GloriaGreen
                            )
                        }
                        "ready" -> {
                            Icon(
                                imageVector = Icons.Rounded.DoneAll,
                                contentDescription = null,
                                tint = AppColors.GloriaGreen,
                                modifier = Modifier.size(16.dp)
                            )
                            Text(
                                text = "Ready at counter",
                                fontSize = 13.sp,
                                color = AppColors.GloriaGreen
                            )
                        }
                        "completed" -> {
                            Icon(
                                imageVector = Icons.Rounded.DoneAll,
                                contentDescription = null,
                                tint = AppColors.GloriaGreen,
                                modifier = Modifier.size(16.dp)
                            )
                            Text(
                                text = if (order.paymentStatus == "paid") "Completed & paid" else "Completed",
                                fontSize = 13.sp,
                                color = AppColors.Muted
                            )
                        }
                        "cancelled" -> {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = null,
                                tint = AppColors.GloriaRed,
                                modifier = Modifier.size(15.dp)
                            )
                            Text(
                                text = "Declined",
                                fontSize = 13.sp,
                                color = AppColors.GloriaRed
                            )
                        }
                    }
                }
            }

            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = CanadianFormat.formatCad(order.totalCents),
                    fontSize = 16.sp,
                    color = AppColors.Muted
                )
                if (order.partySize != null && order.partySize > 0) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(3.dp)
                    ) {
                        Text(
                            text = "${order.partySize}",
                            fontSize = 12.sp,
                            color = AppColors.Muted
                        )
                        Icon(
                            imageVector = Icons.Rounded.Group,
                            contentDescription = null,
                            tint = AppColors.Muted,
                            modifier = Modifier.size(14.dp)
                        )
                    }
                }
            }
        }
        HorizontalDivider(color = AppColors.Divider)
    }
}
