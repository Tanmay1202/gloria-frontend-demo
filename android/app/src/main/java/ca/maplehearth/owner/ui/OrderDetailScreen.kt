package ca.maplehearth.owner.ui

import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DoneAll
import androidx.compose.material.icons.rounded.Email
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.NotificationsOff
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.Timer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ca.maplehearth.owner.model.CanadianFormat
import ca.maplehearth.owner.model.RestaurantOrder
import ca.maplehearth.owner.model.RestaurantSettings
import kotlinx.coroutines.delay

@Composable
fun OrderDetailScreen(
    order: RestaurantOrder,
    settings: RestaurantSettings,
    isBusy: Boolean,
    isRinging: Boolean,
    onBack: () -> Unit,
    onAccept: (minutes: Int) -> Unit,
    onDecline: (reason: String) -> Unit,
    onMarkReady: () -> Unit,
    onComplete: () -> Unit,
    onPrint: () -> Unit,
    onMuteRing: () -> Unit
) {
    val context = LocalContext.current
    var orderInfoExpanded by remember { mutableStateOf(true) }
    var customerExpanded by remember { mutableStateOf(true) }
    var showPrepPickerDialog by remember { mutableStateOf(false) }
    var showDeclineDialog by remember { mutableStateOf(false) }
    var showOverflowMenu by remember { mutableStateOf(false) }
    var selectedPrepMins by remember(order.id) {
        mutableIntStateOf(order.estimatedMinutes ?: settings.estimatedPrepMinutes)
    }

    // Tick every second for the live GloriaFood countdown timer (03:49)
    var tick by remember { mutableIntStateOf(0) }
    LaunchedEffect(order.id, order.status) {
        while (order.status == "pending" || order.status == "preparing") {
            delay(1000L)
            tick++
        }
    }
    val countdownText = remember(tick, order.createdAt) {
        CanadianFormat.formatCountdownMmSs(order.createdAt, 4)
    }

    Scaffold(
        containerColor = AppColors.White,
        topBar = {
            Surface(color = AppColors.White) {
                Column(modifier = Modifier.statusBarsPadding()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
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
                            text = CanadianFormat.formatCad(order.totalCents),
                            fontSize = 21.sp,
                            fontWeight = FontWeight.Medium,
                            color = AppColors.Ink,
                            modifier = Modifier.weight(1f)
                        )
                        if (isRinging && order.status == "pending") {
                            TextButton(onClick = onMuteRing) {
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

                    // GloriaFood Badges Row: dark PICKUP pill + outlined CARD AT PICKUP COUNTER pill
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 60.dp, end = 16.dp, bottom = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Surface(
                            color = AppColors.CharcoalPill,
                            shape = RoundedCornerShape(999.dp)
                        ) {
                            Text(
                                text = CanadianFormat.orderTypePill(order),
                                color = Color.White,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
                            )
                        }

                        Surface(
                            color = AppColors.White,
                            border = BorderStroke(1.dp, AppColors.Ink.copy(alpha = 0.35f)),
                            shape = RoundedCornerShape(999.dp)
                        ) {
                            Text(
                                text = CanadianFormat.paymentMethodPill(order),
                                color = AppColors.Ink,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
                            )
                        }
                    }
                }
            }
        },
        bottomBar = {
            Surface(
                color = AppColors.White,
                shadowElevation = 8.dp
            ) {
                Column(modifier = Modifier.navigationBarsPadding()) {
                    HorizontalDivider(color = AppColors.Divider)

                    when (order.status) {
                        "pending" -> {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Surface(
                                    onClick = { if (!isBusy) showDeclineDialog = true },
                                    color = AppColors.GloriaRed,
                                    shape = RoundedCornerShape(6.dp),
                                    modifier = Modifier.size(56.dp, 48.dp)
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(
                                            imageVector = Icons.Rounded.Close,
                                            contentDescription = "Decline order",
                                            tint = Color.White,
                                            modifier = Modifier.size(22.dp)
                                        )
                                    }
                                }

                                Button(
                                    onClick = { showPrepPickerDialog = true },
                                    enabled = !isBusy,
                                    shape = RoundedCornerShape(6.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = AppColors.GloriaGreen),
                                    modifier = Modifier.weight(1f).height(48.dp)
                                ) {
                                    if (isBusy) {
                                        CircularProgressIndicator(
                                            color = Color.White,
                                            strokeWidth = 2.dp,
                                            modifier = Modifier.size(20.dp)
                                        )
                                    } else {
                                        Text(
                                            text = "ACCEPT ($countdownText)",
                                            fontSize = 15.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = Color.White
                                        )
                                    }
                                }
                            }
                        }

                        "preparing" -> {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Timer,
                                        contentDescription = null,
                                        tint = AppColors.Muted,
                                        modifier = Modifier.size(20.dp)
                                    )
                                    Text(
                                        text = "${order.estimatedMinutes ?: 20} min",
                                        fontSize = 15.sp,
                                        color = AppColors.Muted
                                    )
                                }

                                Button(
                                    onClick = onMarkReady,
                                    enabled = !isBusy,
                                    shape = RoundedCornerShape(6.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = AppColors.GloriaOrange),
                                    modifier = Modifier.height(42.dp)
                                ) {
                                    Text(
                                        text = "MARK READY",
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }

                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    IconButton(onClick = onPrint) {
                                        Icon(
                                            imageVector = Icons.Rounded.Print,
                                            contentDescription = "Print receipt",
                                            tint = AppColors.Muted
                                        )
                                    }
                                    Box {
                                        IconButton(onClick = { showOverflowMenu = true }) {
                                            Icon(
                                                imageVector = Icons.Rounded.MoreVert,
                                                contentDescription = "More actions",
                                                tint = AppColors.Muted
                                            )
                                        }
                                        DropdownMenu(
                                            expanded = showOverflowMenu,
                                            onDismissRequest = { showOverflowMenu = false }
                                        ) {
                                            DropdownMenuItem(
                                                text = { Text("Cancel Order", color = AppColors.GloriaRed) },
                                                onClick = {
                                                    showOverflowMenu = false
                                                    showDeclineDialog = true
                                                }
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        "ready" -> {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                IconButton(onClick = onPrint) {
                                    Icon(
                                        imageVector = Icons.Rounded.Print,
                                        contentDescription = "Print receipt",
                                        tint = AppColors.Muted
                                    )
                                }
                                Button(
                                    onClick = onComplete,
                                    enabled = !isBusy,
                                    shape = RoundedCornerShape(6.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = AppColors.Ink),
                                    modifier = Modifier.weight(1f).height(46.dp)
                                ) {
                                    Text(
                                        text = "COMPLETE & MARK PAID",
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }

                        else -> {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = if (order.status == "completed") "Order Completed & Paid" else "Order Cancelled",
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = AppColors.Muted
                                )
                                IconButton(onClick = onPrint) {
                                    Icon(
                                        imageVector = Icons.Rounded.Print,
                                        contentDescription = "Print receipt",
                                        tint = AppColors.Muted
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
        ) {
            // GloriaFood Green Status Strip (Accepted / Accepted & printed)
            if (order.status != "pending") {
                val (stripBg, stripFg, stripText) = when {
                    order.status == "cancelled" -> Triple(
                        AppColors.GloriaRedBg,
                        AppColors.GloriaRed,
                        "Declined${if (!order.cancelReason.isNullOrBlank()) ": ${order.cancelReason}" else ""}"
                    )
                    order.status == "ready" -> Triple(
                        AppColors.GloriaGreenBg,
                        AppColors.GloriaGreen,
                        if (order.orderType == "delivery") "Ready / Out for delivery" else "Ready for pickup / counter"
                    )
                    order.status == "completed" -> Triple(
                        AppColors.GloriaGreenBg,
                        AppColors.GloriaGreen,
                        "Completed & paid"
                    )
                    order.isPrinted -> Triple(
                        AppColors.GloriaGreenBg,
                        AppColors.GloriaGreen,
                        "Accepted & printed"
                    )
                    else -> Triple(AppColors.GloriaGreenBg, AppColors.GloriaGreen, "Accepted")
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(stripBg)
                        .padding(vertical = 8.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = if (order.status == "cancelled") Icons.Rounded.Close else if (order.isPrinted || order.status != "preparing") Icons.Rounded.DoneAll else Icons.Rounded.Check,
                        contentDescription = null,
                        tint = stripFg,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = stripText,
                        color = stripFg,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium
                    )
                }
            }

            // Collapsible Order Metadata
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { orderInfoExpanded = !orderInfoExpanded },
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    MetaRow(label = "ID", value = order.orderCode, modifier = Modifier.weight(1f))
                    Icon(
                        imageVector = if (orderInfoExpanded) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.KeyboardArrowDown,
                        contentDescription = null,
                        tint = AppColors.Muted
                    )
                }

                if (orderInfoExpanded) {
                    Spacer(modifier = Modifier.height(6.dp))
                    MetaRow(
                        label = "Placed on:",
                        value = CanadianFormat.formatGloriaDateTime(order.createdAt, settings.timezone)
                    )
                    if (!order.acceptedAt.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        MetaRow(
                            label = "Accepted on:",
                            value = CanadianFormat.formatGloriaDateTime(order.acceptedAt, settings.timezone)
                        )
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    MetaRow(label = "Fulfillment:", value = order.fulfillmentLabel)
                    if (order.orderType == "delivery" && !order.deliveryAddress.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        MetaRow(
                            label = "Deliver To:",
                            value = order.deliveryAddress +
                                (if (!order.deliveryInstructions.isNullOrBlank()) " (${order.deliveryInstructions})" else "")
                        )
                    }
                }
            }

            HorizontalDivider(color = AppColors.Divider)

            // Collapsible Customer Section with GloriaFood "1st order" blue star
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { customerExpanded = !customerExpanded },
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(
                            text = order.customerName,
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Medium,
                            color = AppColors.Ink
                        )
                        Icon(
                            imageVector = Icons.Rounded.Star,
                            contentDescription = null,
                            tint = AppColors.GloriaBlue,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = if (order.customerOrderNumber <= 1) "1st order" else "Order #${order.customerOrderNumber}",
                            fontSize = 13.sp,
                            color = AppColors.GloriaBlue,
                            fontWeight = FontWeight.Medium
                        )
                    }
                    Icon(
                        imageVector = if (customerExpanded) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.KeyboardArrowDown,
                        contentDescription = null,
                        tint = AppColors.Muted
                    )
                }

                if (customerExpanded) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Row(
                        modifier = Modifier
                            .clickable {
                                val dial = Intent(Intent.ACTION_DIAL, Uri.parse("tel:${order.customerPhone}"))
                                context.startActivity(dial)
                            }
                            .padding(vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Call,
                            contentDescription = "Call customer",
                            tint = AppColors.Muted,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = order.customerPhone,
                            fontSize = 15.sp,
                            color = AppColors.Ink
                        )
                    }

                    if (!order.customerEmail.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Email,
                                contentDescription = null,
                                tint = AppColors.Muted,
                                modifier = Modifier.size(16.dp)
                            )
                            Text(
                                text = order.customerEmail,
                                fontSize = 15.sp,
                                color = AppColors.Ink
                            )
                        }
                    }

                    if (order.customerOrderNumber <= 1) {
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = "First time order! You may want to confirm with this client by calling.",
                            fontSize = 13.sp,
                            color = AppColors.GloriaBlue
                        )
                    }
                }
            }

            HorizontalDivider(color = AppColors.Divider)

            // Order Items & Totals (matches GloriaFood receipt breakdown)
            Column(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = "Order items",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Medium,
                    color = AppColors.Ink
                )

                order.itemsJson.forEach { line ->
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                                Text(
                                    text = "${line.quantity} x",
                                    fontSize = 15.sp,
                                    color = AppColors.Ink,
                                    modifier = Modifier.width(34.dp)
                                )
                                Text(
                                    text = line.name,
                                    fontSize = 15.sp,
                                    color = AppColors.Ink
                                )
                            }
                            Text(
                                text = CanadianFormat.formatPlainAmount(line.unitPriceCents * line.quantity),
                                fontSize = 15.sp,
                                color = AppColors.Ink
                            )
                        }

                        line.addons.forEach { addon ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(start = 34.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = "${addon.groupName}: ${addon.optionName}",
                                    fontSize = 13.sp,
                                    color = AppColors.Muted,
                                    modifier = Modifier.weight(1f).padding(end = 8.dp)
                                )
                                if (addon.priceCents > 0) {
                                    Text(
                                        text = "+${CanadianFormat.formatPlainAmount(addon.priceCents * line.quantity)}",
                                        fontSize = 13.sp,
                                        color = AppColors.Muted
                                    )
                                }
                            }
                        }

                        if (!line.notes.isNullOrBlank()) {
                            Text(
                                text = "Note: ${line.notes}",
                                fontSize = 13.sp,
                                fontStyle = FontStyle.Italic,
                                color = AppColors.GloriaOrange,
                                modifier = Modifier.padding(start = 34.dp)
                            )
                        }
                    }
                }

                if (!order.specialInstructions.isNullOrBlank()) {
                    Surface(
                        color = AppColors.GloriaOrangeSoft,
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = "Special instructions: ${order.specialInstructions}",
                            fontSize = 13.sp,
                            color = AppColors.Ink,
                            modifier = Modifier.padding(10.dp)
                        )
                    }
                }

                Spacer(modifier = Modifier.height(6.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Sub-Total:", fontSize = 15.sp, color = AppColors.Muted)
                    Text(CanadianFormat.formatCad(order.subtotalCents), fontSize = 15.sp, color = AppColors.Muted)
                }
                if (order.discountCents > 0) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(order.appliedOfferTitle ?: "Offer Discount:", fontSize = 15.sp, color = AppColors.GloriaGreen)
                        Text("-${CanadianFormat.formatCad(order.discountCents)}", fontSize = 15.sp, color = AppColors.GloriaGreen)
                    }
                }
                if (order.orderType == "delivery") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text("Delivery Fee:", fontSize = 15.sp, color = AppColors.Muted)
                        Text(
                            if (order.deliveryFeeCents > 0) CanadianFormat.formatCad(order.deliveryFeeCents) else "FREE",
                            fontSize = 15.sp,
                            color = AppColors.Muted
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("${order.taxLabel}:", fontSize = 15.sp, color = AppColors.Muted)
                    Text(CanadianFormat.formatCad(order.taxCents), fontSize = 15.sp, color = AppColors.Muted)
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Total", fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AppColors.Ink)
                    Text(CanadianFormat.formatCad(order.totalCents), fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AppColors.Ink)
                }
            }
        }
    }

    // Quick Prep ETA Confirmation Dialog when tapping ACCEPT
    if (showPrepPickerDialog) {
        AlertDialog(
            onDismissRequest = { showPrepPickerDialog = false },
            containerColor = AppColors.White,
            title = { Text("Select Prep Time", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = "How many minutes until this order is ready?",
                        fontSize = 13.sp,
                        color = AppColors.Muted
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        listOf(15, 20, 30, 45).forEach { mins ->
                            val selected = selectedPrepMins == mins
                            Surface(
                                onClick = { selectedPrepMins = mins },
                                color = if (selected) AppColors.GloriaGreen else AppColors.IconCircleBg,
                                shape = RoundedCornerShape(8.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Box(
                                    modifier = Modifier.padding(vertical = 10.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(
                                        text = "${mins}m",
                                        fontWeight = FontWeight.Bold,
                                        color = if (selected) Color.White else AppColors.Ink
                                    )
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        showPrepPickerDialog = false
                        onAccept(selectedPrepMins)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = AppColors.GloriaGreen)
                ) {
                    Text("Accept ($selectedPrepMins min)")
                }
            },
            dismissButton = {
                TextButton(onClick = { showPrepPickerDialog = false }) {
                    Text("Cancel", color = AppColors.Muted)
                }
            }
        )
    }

    if (showDeclineDialog) {
        var reason by remember { mutableStateOf("Kitchen too busy right now") }
        AlertDialog(
            onDismissRequest = { showDeclineDialog = false },
            containerColor = AppColors.White,
            title = { Text("Decline Order #${order.orderCode}?", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("Kitchen too busy right now", "Item out of stock", "Closing shortly").forEach { preset ->
                        Surface(
                            onClick = { reason = preset },
                            color = if (reason == preset) AppColors.GloriaOrangeSoft else AppColors.Background,
                            shape = RoundedCornerShape(8.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = preset,
                                fontSize = 13.sp,
                                modifier = Modifier.padding(10.dp),
                                color = AppColors.Ink
                            )
                        }
                    }
                    OutlinedTextField(
                        value = reason,
                        onValueChange = { reason = it },
                        label = { Text("Reason") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        showDeclineDialog = false
                        onDecline(reason.ifBlank { "Unable to fulfill order" })
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = AppColors.GloriaRed)
                ) {
                    Text("Decline Order")
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeclineDialog = false }) {
                    Text("Back", color = AppColors.Muted)
                }
            }
        )
    }
}

@Composable
private fun MetaRow(label: String, value: String, modifier: Modifier = Modifier) {
    Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically) {
        Text(
            text = label,
            fontSize = 14.sp,
            color = AppColors.Muted,
            modifier = Modifier.width(120.dp)
        )
        Text(
            text = value,
            fontSize = 14.sp,
            color = AppColors.Ink
        )
    }
}
