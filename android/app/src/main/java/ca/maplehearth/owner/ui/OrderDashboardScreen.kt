package ca.maplehearth.owner.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.BatteryAlert
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.DoneAll
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.NotificationsOff
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.ShoppingBag
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ca.maplehearth.owner.model.CanadianFormat
import ca.maplehearth.owner.model.ConnectionState
import ca.maplehearth.owner.model.OrderTab
import ca.maplehearth.owner.model.RestaurantOrder
import ca.maplehearth.owner.service.OrderUiState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OrderDashboardScreen(
    state: OrderUiState,
    onAcceptOrder: (orderId: String, minutes: Int) -> Unit,
    onMarkReady: (orderId: String) -> Unit,
    onCompleteOrder: (orderId: String) -> Unit,
    onMarkPaidOnly: (order: RestaurantOrder) -> Unit,
    onDeclineOrder: (orderId: String, reason: String) -> Unit,
    onMuteRinging: () -> Unit,
    onTestRing: () -> Unit,
    onToggleAcceptingOrders: (Boolean) -> Unit,
    onToggleBuiltInBell: (Boolean) -> Unit,
    onRefreshNow: () -> Unit,
    onDismissError: () -> Unit,
    onSignOut: () -> Unit
) {
    val context = LocalContext.current
    var selectedTab by remember { mutableStateOf(OrderTab.INCOMING) }
    var showSettingsSheet by remember { mutableStateOf(false) }
    var decliningOrder by remember { mutableStateOf<RestaurantOrder?>(null) }

    val incomingOrders = remember(state.orders) { state.orders.filter { it.status == "pending" } }
    val preparingOrders = remember(state.orders) { state.orders.filter { it.status == "preparing" } }
    val readyOrders = remember(state.orders) { state.orders.filter { it.status == "ready" } }
    val doneOrders = remember(state.orders) {
        state.orders.filter { it.status == "completed" || it.status == "cancelled" }
    }

    // Auto-switch to Incoming tab when ringing starts so owner sees new order immediately
    LaunchedEffect(state.isRinging, incomingOrders.size) {
        if (state.isRinging && incomingOrders.isNotEmpty()) {
            selectedTab = OrderTab.INCOMING
        }
    }

    val displayedOrders = when (selectedTab) {
        OrderTab.INCOMING -> incomingOrders
        OrderTab.PREPARING -> preparingOrders
        OrderTab.READY -> readyOrders
        OrderTab.DONE -> doneOrders
    }

    Scaffold(
        containerColor = AppColors.Background,
        topBar = {
            DashboardTopBar(
                restaurantName = state.settings.name,
                connectionState = state.connectionState,
                isAcceptingOrders = state.settings.isAcceptingOrders,
                onToggleAccepting = onToggleAcceptingOrders,
                onTestRing = onTestRing,
                onOpenSettings = { showSettingsSheet = true }
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            // Urgent Ringing Banner
            AnimatedVisibility(visible = state.isRinging) {
                Surface(
                    color = AppColors.Maple,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                    shape = RoundedCornerShape(16.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.NotificationsActive,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(22.dp)
                            )
                            Column {
                                Text(
                                    text = "${incomingOrders.size} New Order${if (incomingOrders.size > 1) "s" else ""} Ringing",
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp
                                )
                                Text(
                                    text = "Accept to start prep & stop ring",
                                    color = Color.White.copy(alpha = 0.88f),
                                    fontSize = 12.sp
                                )
                            }
                        }

                        Surface(
                            onClick = onMuteRinging,
                            color = Color.White,
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.NotificationsOff,
                                    contentDescription = null,
                                    tint = AppColors.Maple,
                                    modifier = Modifier.size(16.dp)
                                )
                                Text(
                                    text = "Mute",
                                    color = AppColors.Maple,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp
                                )
                            }
                        }
                    }
                }
            }

            // Inline Error Banner (if network hiccup)
            AnimatedVisibility(visible = !state.errorBanner.isNullOrBlank()) {
                Surface(
                    color = AppColors.DangerLight,
                    border = BorderStroke(1.dp, AppColors.Danger.copy(alpha = 0.25f)),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = state.errorBanner.orEmpty(),
                            color = AppColors.Danger,
                            fontSize = 12.sp,
                            modifier = Modifier.weight(1f)
                        )
                        TextButton(onClick = onDismissError) {
                            Text("Dismiss", fontSize = 12.sp, color = AppColors.Danger)
                        }
                    }
                }
            }

            // Segmented Tabs
            OrderTabsRow(
                selectedTab = selectedTab,
                counts = mapOf(
                    OrderTab.INCOMING to incomingOrders.size,
                    OrderTab.PREPARING to preparingOrders.size,
                    OrderTab.READY to readyOrders.size,
                    OrderTab.DONE to doneOrders.size
                ),
                onSelect = { selectedTab = it }
            )

            // Orders List
            if (displayedOrders.isEmpty()) {
                EmptyTabPlaceholder(tab = selectedTab, onRefreshNow = onRefreshNow)
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 28.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    items(displayedOrders, key = { it.id }) { order ->
                        OrderCard(
                            order = order,
                            timezone = state.settings.timezone,
                            isBusy = order.id in state.actionInFlightIds,
                            onAccept = { mins -> onAcceptOrder(order.id, mins) },
                            onMarkReady = { onMarkReady(order.id) },
                            onComplete = { onCompleteOrder(order.id) },
                            onMarkPaidOnly = { onMarkPaidOnly(order) },
                            onDeclineClick = { decliningOrder = order },
                            onDialPhone = { phone ->
                                val dial = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone"))
                                context.startActivity(dial)
                            }
                        )
                    }
                }
            }
        }
    }

    if (decliningOrder != null) {
        DeclineOrderDialog(
            orderCode = decliningOrder!!.orderCode,
            onDismiss = { decliningOrder = null },
            onConfirm = { reason ->
                val targetId = decliningOrder!!.id
                decliningOrder = null
                onDeclineOrder(targetId, reason)
            }
        )
    }

    if (showSettingsSheet) {
        ModalBottomSheet(
            onDismissRequest = { showSettingsSheet = false },
            containerColor = AppColors.Surface
        ) {
            SettingsBottomSheetContent(
                context = context,
                userEmail = state.userEmail,
                connectionState = state.connectionState,
                useBuiltInBell = state.useBuiltInBell,
                onToggleBuiltInBell = onToggleBuiltInBell,
                onTestRing = onTestRing,
                onRefreshNow = {
                    onRefreshNow()
                    showSettingsSheet = false
                },
                onSignOut = {
                    showSettingsSheet = false
                    onSignOut()
                }
            )
        }
    }
}

@Composable
private fun DashboardTopBar(
    restaurantName: String,
    connectionState: ConnectionState,
    isAcceptingOrders: Boolean,
    onToggleAccepting: (Boolean) -> Unit,
    onTestRing: () -> Unit,
    onOpenSettings: () -> Unit
) {
    Surface(
        color = AppColors.Surface,
        shadowElevation = 1.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = restaurantName,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = AppColors.Ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(modifier = Modifier.height(2.dp))
                ConnectionBadge(connectionState = connectionState)
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                IconButton(onClick = onTestRing) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.VolumeUp,
                        contentDescription = "Test ring sound",
                        tint = AppColors.Ink
                    )
                }

                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (isAcceptingOrders) AppColors.PineLight else AppColors.AmberLight,
                    modifier = Modifier.padding(end = 2.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(start = 10.dp, end = 6.dp, top = 2.dp, bottom = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = if (isAcceptingOrders) "OPEN" else "PAUSED",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (isAcceptingOrders) AppColors.Pine else AppColors.Amber
                        )
                        Switch(
                            checked = isAcceptingOrders,
                            onCheckedChange = onToggleAccepting,
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = Color.White,
                                checkedTrackColor = AppColors.Pine,
                                uncheckedThumbColor = Color.White,
                                uncheckedTrackColor = AppColors.Amber
                            ),
                            modifier = Modifier.height(30.dp)
                        )
                    }
                }

                IconButton(onClick = onOpenSettings) {
                    Icon(
                        imageVector = Icons.Rounded.Settings,
                        contentDescription = "Device settings",
                        tint = AppColors.Ink
                    )
                }
            }
        }
    }
}

@Composable
private fun ConnectionBadge(connectionState: ConnectionState) {
    val (label, dotColor, textColor) = when (connectionState) {
        ConnectionState.LIVE -> Triple("LIVE · Listening", AppColors.Pine, AppColors.Pine)
        ConnectionState.SYNCING_POLL -> Triple("SYNCING · Auto-Poll", AppColors.Amber, AppColors.Amber)
        ConnectionState.CONNECTING -> Triple("CONNECTING...", AppColors.Amber, AppColors.Muted)
        ConnectionState.DISCONNECTED -> Triple("OFFLINE · Retrying", AppColors.Danger, AppColors.Danger)
        ConnectionState.SIGNED_OUT -> Triple("SIGNED OUT", AppColors.Muted, AppColors.Muted)
    }

    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp)
    ) {
        Box(
            modifier = Modifier
                .size(8.dp)
                .clip(CircleShape)
                .background(dotColor)
        )
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = textColor
        )
    }
}

@Composable
private fun OrderTabsRow(
    selectedTab: OrderTab,
    counts: Map<OrderTab, Int>,
    onSelect: (OrderTab) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        OrderTab.entries.forEach { tab ->
            val selected = tab == selectedTab
            val count = counts[tab] ?: 0
            val urgentIncoming = tab == OrderTab.INCOMING && count > 0

            val bgColor = when {
                selected -> AppColors.Ink
                urgentIncoming -> AppColors.MapleLight
                else -> AppColors.Surface
            }
            val textColor = when {
                selected -> Color.White
                urgentIncoming -> AppColors.Maple
                else -> AppColors.Muted
            }
            val border = when {
                selected -> null
                urgentIncoming -> BorderStroke(1.dp, AppColors.Maple.copy(alpha = 0.45f))
                else -> BorderStroke(1.dp, AppColors.Border)
            }

            Surface(
                onClick = { onSelect(tab) },
                color = bgColor,
                border = border,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.weight(1f)
            ) {
                Column(
                    modifier = Modifier.padding(vertical = 9.dp, horizontal = 4.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = "$count",
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = textColor
                    )
                    Text(
                        text = tab.label,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = textColor,
                        maxLines = 1
                    )
                }
            }
        }
    }
}

@Composable
private fun OrderCard(
    order: RestaurantOrder,
    timezone: String,
    isBusy: Boolean,
    onAccept: (minutes: Int) -> Unit,
    onMarkReady: () -> Unit,
    onComplete: () -> Unit,
    onMarkPaidOnly: () -> Unit,
    onDeclineClick: () -> Unit,
    onDialPhone: (String) -> Unit
) {
    val isPending = order.status == "pending"
    val isPreparing = order.status == "preparing"
    val isReady = order.status == "ready"
    val isCancelled = order.status == "cancelled"

    var selectedPrepMins by remember(order.id) { mutableIntStateOf(order.estimatedMinutes ?: 20) }

    val cardBorder = when {
        isPending -> BorderStroke(2.dp, AppColors.Maple)
        isReady -> BorderStroke(1.5.dp, AppColors.Pine.copy(alpha = 0.65f))
        else -> BorderStroke(1.dp, AppColors.Border)
    }

    Surface(
        color = AppColors.Surface,
        border = cardBorder,
        shape = RoundedCornerShape(20.dp),
        shadowElevation = if (isPending) 3.dp else 0.5.dp,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Top Row: Unique Order ID + Timestamp
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = order.orderCode,
                        fontSize = 22.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = if (isPending) AppColors.Maple else AppColors.Ink
                    )
                    StatusPill(status = order.status)
                }

                Column(horizontalAlignment = Alignment.End) {
                    Text(
                        text = CanadianFormat.formatRelativeAge(order.createdAt),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (isPending) AppColors.Maple else AppColors.Muted
                    )
                    Text(
                        text = CanadianFormat.formatLocalTime(order.createdAt, timezone),
                        fontSize = 11.sp,
                        color = AppColors.Muted
                    )
                }
            }

            // Order Type + Payment Badges
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                InfoBadge(
                    icon = if (order.orderType == "dine_in") Icons.Rounded.Restaurant else Icons.Rounded.ShoppingBag,
                    text = CanadianFormat.orderTypeDisplay(order),
                    bgColor = AppColors.SurfaceMuted,
                    contentColor = AppColors.Ink
                )

                val isCash = order.paymentMethod == "cash_on_counter"
                InfoBadge(
                    icon = if (isCash) Icons.Rounded.Payments else Icons.Rounded.CreditCard,
                    text = CanadianFormat.paymentMethodDisplay(order.paymentMethod),
                    bgColor = if (isCash) AppColors.AmberLight else AppColors.IndigoLight,
                    contentColor = if (isCash) AppColors.Amber else AppColors.Indigo
                )

                if (order.paymentStatus == "paid") {
                    InfoBadge(
                        icon = Icons.Rounded.CheckCircle,
                        text = "PAID",
                        bgColor = AppColors.PineLight,
                        contentColor = AppColors.Pine
                    )
                }
            }

            // Customer Row
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = order.customerName,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = AppColors.Ink
                )
                Surface(
                    onClick = { onDialPhone(order.customerPhone) },
                    color = AppColors.Background,
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Call,
                            contentDescription = "Call customer",
                            tint = AppColors.Pine,
                            modifier = Modifier.size(14.dp)
                        )
                        Text(
                            text = order.customerPhone,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = AppColors.Ink
                        )
                    }
                }
            }

            HorizontalDivider(color = AppColors.Border)

            // Items List
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                order.itemsJson.forEach { item ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top
                    ) {
                        Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                            Text(
                                text = "${item.quantity}×  ${item.name}",
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = AppColors.Ink
                            )
                            if (!item.notes.isNullOrBlank()) {
                                Text(
                                    text = "Note: ${item.notes}",
                                    fontSize = 12.sp,
                                    fontStyle = FontStyle.Italic,
                                    color = AppColors.Maple
                                )
                            }
                        }
                        Text(
                            text = CanadianFormat.formatCad(item.lineTotalCents),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium,
                            color = AppColors.Ink
                        )
                    }
                }
            }

            if (!order.specialInstructions.isNullOrBlank()) {
                Surface(
                    color = AppColors.AmberLight,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Kitchen Note: ${order.specialInstructions}",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        color = AppColors.Amber,
                        modifier = Modifier.padding(10.dp)
                    )
                }
            }

            if (isCancelled && !order.cancelReason.isNullOrBlank()) {
                Surface(
                    color = AppColors.DangerLight,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Declined: ${order.cancelReason}",
                        fontSize = 12.sp,
                        color = AppColors.Danger,
                        modifier = Modifier.padding(10.dp)
                    )
                }
            }

            // CAD Total Bar
            Surface(
                color = AppColors.Background,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Sub ${CanadianFormat.formatCad(order.subtotalCents)} · ${order.taxLabel} ${CanadianFormat.formatCad(order.taxCents)}",
                        fontSize = 12.sp,
                        color = AppColors.Muted
                    )
                    Text(
                        text = "${CanadianFormat.formatCad(order.totalCents)} CAD",
                        fontSize = 16.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = AppColors.Ink
                    )
                }
            }

            // Action Controls
            if (isPending) {
                // Prep time quick selector
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = "Prep ETA:",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = AppColors.Muted
                    )
                    listOf(15, 20, 30, 45).forEach { mins ->
                        val active = selectedPrepMins == mins
                        Surface(
                            onClick = { selectedPrepMins = mins },
                            color = if (active) AppColors.Ink else AppColors.SurfaceMuted,
                            shape = RoundedCornerShape(8.dp)
                        ) {
                            Text(
                                text = "${mins}m",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = if (active) Color.White else AppColors.Ink,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                            )
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    OutlinedButton(
                        onClick = onDeclineClick,
                        enabled = !isBusy,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, AppColors.Border),
                        modifier = Modifier.height(48.dp)
                    ) {
                        Text("Decline", color = AppColors.Danger, fontWeight = FontWeight.SemiBold)
                    }

                    Button(
                        onClick = { onAccept(selectedPrepMins) },
                        enabled = !isBusy,
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = AppColors.Maple),
                        modifier = Modifier.weight(1f).height(48.dp)
                    ) {
                        if (isBusy) {
                            CircularProgressIndicator(
                                color = Color.White,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp)
                            )
                        } else {
                            Text(
                                text = "Accept (${selectedPrepMins}m)",
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp
                            )
                        }
                    }
                }
            } else if (isPreparing) {
                Button(
                    onClick = onMarkReady,
                    enabled = !isBusy,
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AppColors.Pine),
                    modifier = Modifier.fillMaxWidth().height(48.dp)
                ) {
                    if (isBusy) {
                        CircularProgressIndicator(
                            color = Color.White,
                            strokeWidth = 2.dp,
                            modifier = Modifier.size(18.dp)
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Rounded.CheckCircle,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Mark Order Ready", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    }
                }
            } else if (isReady) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (order.paymentStatus != "paid") {
                        OutlinedButton(
                            onClick = onMarkPaidOnly,
                            enabled = !isBusy,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.height(48.dp)
                        ) {
                            Text("Paid Only", color = AppColors.Pine, fontWeight = FontWeight.SemiBold)
                        }
                    }

                    Button(
                        onClick = onComplete,
                        enabled = !isBusy,
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = AppColors.Ink),
                        modifier = Modifier.weight(1f).height(48.dp)
                    ) {
                        if (isBusy) {
                            CircularProgressIndicator(
                                color = Color.White,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp)
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.DoneAll,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = if (order.paymentStatus == "paid") "Complete Order" else "Complete & Mark Paid",
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StatusPill(status: String) {
    val (label, bg, fg) = when (status) {
        "pending" -> Triple("RINGING", AppColors.MapleLight, AppColors.Maple)
        "preparing" -> Triple("PREPARING", AppColors.AmberLight, AppColors.Amber)
        "ready" -> Triple("READY", AppColors.PineLight, AppColors.Pine)
        "completed" -> Triple("COMPLETED", AppColors.SurfaceMuted, AppColors.Muted)
        "cancelled" -> Triple("CANCELLED", AppColors.DangerLight, AppColors.Danger)
        else -> Triple(status.uppercase(), AppColors.SurfaceMuted, AppColors.Muted)
    }

    Surface(color = bg, shape = RoundedCornerShape(8.dp)) {
        Text(
            text = label,
            fontSize = 10.sp,
            fontWeight = FontWeight.Bold,
            color = fg,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
        )
    }
}

@Composable
private fun InfoBadge(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    text: String,
    bgColor: Color,
    contentColor: Color
) {
    Surface(color = bgColor, shape = RoundedCornerShape(8.dp)) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = contentColor,
                modifier = Modifier.size(13.dp)
            )
            Text(
                text = text,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                color = contentColor,
                maxLines = 1
            )
        }
    }
}

@Composable
private fun EmptyTabPlaceholder(tab: OrderTab, onRefreshNow: () -> Unit) {
    val (title, subtitle) = when (tab) {
        OrderTab.INCOMING -> "No incoming orders right now" to "When a customer submits an order, this device rings automatically."
        OrderTab.PREPARING -> "Nothing currently preparing" to "Accepted orders appear here while the kitchen gets them ready."
        OrderTab.READY -> "No orders waiting at counter" to "Orders marked ready appear here until handed over and settled."
        OrderTab.DONE -> "No completed orders yet" to "Completed and declined orders from recent service appear here."
    }

    Box(
        modifier = Modifier.fillMaxSize().padding(32.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                text = title,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                color = AppColors.Ink
            )
            Text(
                text = subtitle,
                fontSize = 13.sp,
                color = AppColors.Muted
            )
            Spacer(modifier = Modifier.height(6.dp))
            OutlinedButton(
                onClick = onRefreshNow,
                shape = RoundedCornerShape(12.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.Refresh,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                    tint = AppColors.Ink
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text("Sync Now", color = AppColors.Ink)
            }
        }
    }
}

@Composable
private fun DeclineOrderDialog(
    orderCode: String,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit
) {
    var reason by remember { mutableStateOf("Kitchen too busy right now") }
    val presets = listOf("Kitchen too busy right now", "Item sold out", "Closing shortly")

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = AppColors.Surface,
        title = {
            Text("Decline $orderCode?", fontWeight = FontWeight.Bold, color = AppColors.Ink)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Select or type a brief note shown to the customer:",
                    fontSize = 13.sp,
                    color = AppColors.Muted
                )
                presets.forEach { preset ->
                    val selected = reason == preset
                    Surface(
                        onClick = { reason = preset },
                        color = if (selected) AppColors.MapleLight else AppColors.Background,
                        border = BorderStroke(
                            1.dp,
                            if (selected) AppColors.Maple else AppColors.Border
                        ),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = preset,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            color = if (selected) AppColors.Maple else AppColors.Ink,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                        )
                    }
                }
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("Custom reason") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp)
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onConfirm(reason.ifBlank { "Unable to fulfill order" }) },
                colors = ButtonDefaults.buttonColors(containerColor = AppColors.Danger)
            ) {
                Text("Decline Order")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel", color = AppColors.Muted)
            }
        }
    )
}

@Composable
private fun SettingsBottomSheetContent(
    context: Context,
    userEmail: String?,
    connectionState: ConnectionState,
    useBuiltInBell: Boolean,
    onToggleBuiltInBell: (Boolean) -> Unit,
    onTestRing: () -> Unit,
    onRefreshNow: () -> Unit,
    onSignOut: () -> Unit
) {
    val pm = remember { context.getSystemService(Context.POWER_SERVICE) as PowerManager }
    val ignoringBattery = remember { pm.isIgnoringBatteryOptimizations(context.packageName) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 12.dp)
            .padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text(
            text = "Counter Device Settings",
            fontSize = 18.sp,
            fontWeight = FontWeight.Bold,
            color = AppColors.Ink
        )

        Surface(
            color = AppColors.Background,
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = "Connected Account",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = AppColors.Muted
                )
                Text(
                    text = userEmail ?: "owner@maplehearth.ca",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = AppColors.Ink
                )
                ConnectionBadge(connectionState = connectionState)
            }
        }

        // Ring sound mode toggle
        Surface(
            color = AppColors.Background,
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier.padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                    Text(
                        text = "Built-in Counter Bell Chime",
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = AppColors.Ink
                    )
                    Text(
                        text = if (useBuiltInBell) "Using crisp synthesized counter bell" else "Using device ringtone (with bell fallback)",
                        fontSize = 12.sp,
                        color = AppColors.Muted
                    )
                }
                Switch(
                    checked = useBuiltInBell,
                    onCheckedChange = onToggleBuiltInBell
                )
            }
        }

        if (!ignoringBattery) {
            Surface(
                color = AppColors.AmberLight,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable {
                        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                            data = Uri.parse("package:${context.packageName}")
                        }
                        context.startActivity(intent)
                    }
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.BatteryAlert,
                        contentDescription = null,
                        tint = AppColors.Amber
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Allow Unrestricted Background",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = AppColors.Amber
                        )
                        Text(
                            text = "Tap to disable battery sleep so orders always ring reliably",
                            fontSize = 12.sp,
                            color = AppColors.Amber
                        )
                    }
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            OutlinedButton(
                onClick = onTestRing,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.weight(1f)
            ) {
                Icon(Icons.AutoMirrored.Rounded.VolumeUp, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("Test Ring")
            }

            OutlinedButton(
                onClick = onRefreshNow,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.weight(1f)
            ) {
                Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("Force Sync")
            }
        }

        OutlinedButton(
            onClick = onSignOut,
            shape = RoundedCornerShape(12.dp),
            border = BorderStroke(1.dp, AppColors.Danger.copy(alpha = 0.4f)),
            modifier = Modifier.fillMaxWidth()
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Rounded.Logout,
                contentDescription = null,
                tint = AppColors.Danger,
                modifier = Modifier.size(16.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text("Sign Out Device", color = AppColors.Danger, fontWeight = FontWeight.SemiBold)
        }
    }
}
