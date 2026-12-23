package ca.maplehearth.owner.service

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import ca.maplehearth.owner.MainActivity
import ca.maplehearth.owner.R
import ca.maplehearth.owner.audio.OrderAlarmManager
import ca.maplehearth.owner.audio.ReceiptPrinter
import ca.maplehearth.owner.data.SessionStore
import ca.maplehearth.owner.data.SupabaseApiException
import ca.maplehearth.owner.data.SupabaseClient
import ca.maplehearth.owner.model.AddonGroupRow
import ca.maplehearth.owner.model.AddonOptionRow
import ca.maplehearth.owner.model.CanadianFormat
import ca.maplehearth.owner.model.ConnectionState
import ca.maplehearth.owner.model.EndOfDayReport
import ca.maplehearth.owner.model.MenuItemRow
import ca.maplehearth.owner.model.RestaurantOrder
import ca.maplehearth.owner.model.RestaurantSettings
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

data class OrderUiState(
    val orders: List<RestaurantOrder> = emptyList(),
    val settings: RestaurantSettings = RestaurantSettings(),
    val menuItems: List<MenuItemRow> = emptyList(),
    val addonGroups: List<AddonGroupRow> = emptyList(),
    val addonOptions: List<AddonOptionRow> = emptyList(),
    val endOfDayReport: EndOfDayReport = EndOfDayReport(),
    val eodLoading: Boolean = false,
    val connectionState: ConnectionState = ConnectionState.CONNECTING,
    val isSignedIn: Boolean = false,
    val isSigningIn: Boolean = false,
    val userEmail: String? = null,
    val isRinging: Boolean = false,
    val mutedPendingIds: Set<String> = emptySet(),
    val useBuiltInBell: Boolean = false,
    val autoRedirectToAll: Boolean = true,
    val autoPrintOnAccept: Boolean = false,
    val selectedPrinterAddress: String? = null,
    val savedPrinterLabel: String = "Android System Print / Save PDF",
    val actionInFlightIds: Set<String> = emptySet(),
    val errorBanner: String? = null,
    val signInError: String? = null
)

object OrderHub {
    private const val MAX_ORDERS_KEPT = 300
    const val CHANNEL_MONITOR = "maple_hearth_monitor"
    const val CHANNEL_INCOMING = "maple_hearth_incoming_orders"
    const val NOTIF_MONITOR_ID = 101
    const val NOTIF_INCOMING_ID = 202
    const val NOTIF_PROBLEM_ID = 303

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private lateinit var appContext: Context
    private lateinit var sessionStore: SessionStore
    private lateinit var alarmManager: OrderAlarmManager

    @Volatile
    private var initialized = false
    private val knownPendingIds = mutableSetOf<String>()

    private val _uiState = MutableStateFlow(OrderUiState())
    val uiState: StateFlow<OrderUiState> = _uiState.asStateFlow()

    @Synchronized
    fun init(context: Context) {
        if (initialized) return
        appContext = context.applicationContext
        sessionStore = SessionStore(appContext)
        alarmManager = OrderAlarmManager(appContext)
        createNotificationChannels()

        _uiState.update {
            it.copy(
                useBuiltInBell = sessionStore.useCounterBellSound,
                autoRedirectToAll = sessionStore.autoRedirectToAll,
                autoPrintOnAccept = sessionStore.autoPrintOnAccept,
                selectedPrinterAddress = sessionStore.selectedPrinterAddress,
                savedPrinterLabel = sessionStore.savedPrinterLabel,
                userEmail = sessionStore.userEmail,
                isSignedIn = sessionStore.hasValidOrRefreshableSession()
            )
        }
        initialized = true
    }

    fun autoConnectIfNeeded() {
        val state = _uiState.value
        if (state.isSigningIn) return

        if (sessionStore.hasValidOrRefreshableSession()) {
            _uiState.update {
                it.copy(
                    isSignedIn = true,
                    userEmail = sessionStore.userEmail,
                    signInError = null
                )
            }
            startMonitorService()
            return
        }

        _uiState.update {
            it.copy(
                isSignedIn = false,
                connectionState = ConnectionState.SIGNED_OUT
            )
        }
    }

    fun signIn(email: String, password: String) {
        if (_uiState.value.isSigningIn) return
        _uiState.update { it.copy(isSigningIn = true, signInError = null, errorBanner = null) }

        scope.launch {
            try {
                val session = SupabaseClient.signInWithPassword(email, password)
                sessionStore.saveSession(session, email.trim())
                setProblemAlert(null)
                _uiState.update {
                    it.copy(
                        isSignedIn = true,
                        isSigningIn = false,
                        userEmail = sessionStore.userEmail,
                        connectionState = ConnectionState.CONNECTING,
                        signInError = null
                    )
                }
                startMonitorService()
                syncNow()
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isSigningIn = false,
                        isSignedIn = false,
                        connectionState = ConnectionState.SIGNED_OUT,
                        signInError = e.message ?: "Unable to sign in"
                    )
                }
            }
        }
    }

    fun signOut() {
        stopMonitorService()
        setProblemAlert(null)
        alarmManager.stopRinging()
        cancelIncomingNotification()
        knownPendingIds.clear()
        sessionStore.clearSession(markManualSignOut = true)
        _uiState.update {
            OrderUiState(
                isSignedIn = false,
                connectionState = ConnectionState.SIGNED_OUT,
                useBuiltInBell = sessionStore.useCounterBellSound,
                autoRedirectToAll = sessionStore.autoRedirectToAll,
                autoPrintOnAccept = sessionStore.autoPrintOnAccept,
                selectedPrinterAddress = sessionStore.selectedPrinterAddress,
                savedPrinterLabel = sessionStore.savedPrinterLabel
            )
        }
    }

    fun updateConnectionState(state: ConnectionState) {
        _uiState.update { it.copy(connectionState = state) }
    }

    fun clearErrorBanner() {
        _uiState.update { it.copy(errorBanner = null) }
    }

    // A refresh token works once. Two refreshes at the same time would sign this device out.
    private val refreshLock = Mutex()

    suspend fun ensureFreshAccessToken(): String? = refreshLock.withLock {
        val current = sessionStore.accessToken
        val refresh = sessionStore.refreshToken
        if (current.isNullOrBlank() || refresh.isNullOrBlank()) return null
        if (!sessionStore.needsRefresh()) return current

        return try {
            val refreshed = SupabaseClient.refreshSession(refresh)
            sessionStore.saveSession(refreshed)
            refreshed.accessToken
        } catch (e: SupabaseApiException) {
            if (e.statusCode == 400 || e.statusCode == 401) {
                handleSessionExpired()
                null
            } else {
                current
            }
        } catch (_: Exception) {
            current
        }
    }

    /** The login was revoked (for example the password changed). Say so loudly: no orders can arrive. */
    private fun handleSessionExpired() {
        val message = "You were signed out. Sign in again to receive orders."
        sessionStore.clearSession(markManualSignOut = false)
        _uiState.update {
            it.copy(
                isSignedIn = false,
                connectionState = ConnectionState.SIGNED_OUT,
                signInError = message
            )
        }
        stopMonitorService()
        setProblemAlert(message)
        alarmManager.playTestRing(_uiState.value.useBuiltInBell)
    }

    private var problemAlert: String? = null

    /** Shows a heads-up alert when orders cannot arrive, and removes it once they can. */
    @Synchronized
    fun setProblemAlert(message: String?) {
        if (message == problemAlert) return
        problemAlert = message
        val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (message == null) {
            nm.cancel(NOTIF_PROBLEM_ID)
            return
        }
        val open = PendingIntent.getActivity(
            appContext,
            2,
            Intent(appContext, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        try {
            nm.notify(
                NOTIF_PROBLEM_ID,
                NotificationCompat.Builder(appContext, CHANNEL_INCOMING)
                    .setSmallIcon(R.drawable.ic_stat_bell)
                    .setContentTitle("Not receiving orders")
                    .setContentText(message)
                    .setStyle(NotificationCompat.BigTextStyle().bigText(message))
                    .setPriority(NotificationCompat.PRIORITY_MAX)
                    .setCategory(NotificationCompat.CATEGORY_ERROR)
                    .setOngoing(true)
                    .setContentIntent(open)
                    .build()
            )
        } catch (_: SecurityException) {
        }
    }

    fun syncNow() {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            try {
                val orders = SupabaseClient.fetchOrders(token)
                val settings = SupabaseClient.fetchRestaurantSettings(token)
                applyFullSnapshot(orders, settings)
                _uiState.update { it.copy(errorBanner = null) }
            } catch (e: Exception) {
                _uiState.update { it.copy(errorBanner = "Sync issue: ${e.message ?: "Network error"}") }
            }
        }
    }

    fun loadMenuAndAddons() {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            try {
                val items = SupabaseClient.fetchMenuItems(token)
                val groups = SupabaseClient.fetchAddonGroups(token)
                val options = SupabaseClient.fetchAddonOptions(token)
                _uiState.update {
                    it.copy(menuItems = items, addonGroups = groups, addonOptions = options)
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(errorBanner = "Failed loading menu: ${e.message}") }
            }
        }
    }

    fun toggleMenuItemAvailable(item: MenuItemRow) {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            val next = !item.isAvailable
            _uiState.update { prev ->
                prev.copy(menuItems = prev.menuItems.map { if (it.id == item.id) it.copy(isAvailable = next) else it })
            }
            try {
                SupabaseClient.setMenuItemAvailable(token, item.id, next)
            } catch (e: Exception) {
                _uiState.update { it.copy(errorBanner = "Menu update failed: ${e.message}") }
                loadMenuAndAddons()
            }
        }
    }

    fun toggleAddonGroupAvailable(group: AddonGroupRow) {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            val next = !group.isAvailable
            _uiState.update { prev ->
                prev.copy(addonGroups = prev.addonGroups.map { if (it.id == group.id) it.copy(isAvailable = next) else it })
            }
            try {
                SupabaseClient.setAddonGroupAvailable(token, group.id, next)
            } catch (e: Exception) {
                _uiState.update { it.copy(errorBanner = "Add-on group update failed: ${e.message}") }
                loadMenuAndAddons()
            }
        }
    }

    fun toggleAddonOptionAvailable(option: AddonOptionRow) {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            val next = !option.isAvailable
            _uiState.update { prev ->
                prev.copy(addonOptions = prev.addonOptions.map { if (it.id == option.id) it.copy(isAvailable = next) else it })
            }
            try {
                SupabaseClient.setAddonOptionAvailable(token, option.id, next)
            } catch (e: Exception) {
                _uiState.update { it.copy(errorBanner = "Add-on update failed: ${e.message}") }
                loadMenuAndAddons()
            }
        }
    }

    fun saveMenuItem(
        id: String?,
        category: String,
        name: String,
        description: String,
        priceCents: Int,
        addonGroupIds: List<String>
    ) {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            try {
                if (id == null) {
                    val nextOrder = (_uiState.value.menuItems.maxOfOrNull { it.sortOrder } ?: 0) + 10
                    SupabaseClient.createMenuItem(token, category, name, description, priceCents, addonGroupIds, nextOrder)
                } else {
                    SupabaseClient.updateMenuItem(token, id, category, name, description, priceCents, addonGroupIds)
                }
                loadMenuAndAddons()
            } catch (e: Exception) {
                _uiState.update { it.copy(errorBanner = "Could not save menu item: ${e.message}") }
            }
        }
    }

    fun deleteMenuItem(id: String) {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            _uiState.update { prev ->
                prev.copy(menuItems = prev.menuItems.filterNot { it.id == id })
            }
            try {
                SupabaseClient.deleteMenuItem(token, id)
            } catch (e: Exception) {
                _uiState.update { it.copy(errorBanner = "Could not delete menu item: ${e.message}") }
                loadMenuAndAddons()
            }
        }
    }

    fun createAddonGroup(name: String, selectionType: String) {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            try {
                val nextOrder = (_uiState.value.addonGroups.maxOfOrNull { it.sortOrder } ?: 0) + 10
                SupabaseClient.createAddonGroup(token, name, selectionType, nextOrder)
                loadMenuAndAddons()
            } catch (e: Exception) {
                _uiState.update { it.copy(errorBanner = "Could not create group: ${e.message}") }
            }
        }
    }

    fun deleteAddonGroup(id: String) {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            try {
                SupabaseClient.deleteAddonGroup(token, id)
                loadMenuAndAddons()
            } catch (e: Exception) {
                _uiState.update { it.copy(errorBanner = "Could not delete group: ${e.message}") }
            }
        }
    }

    fun createAddonOption(groupId: String, name: String, priceCents: Int) {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            try {
                val nextOrder = (_uiState.value.addonOptions.filter { it.groupId == groupId }.maxOfOrNull { it.sortOrder } ?: 0) + 10
                SupabaseClient.createAddonOption(token, groupId, name, priceCents, nextOrder)
                loadMenuAndAddons()
            } catch (e: Exception) {
                _uiState.update { it.copy(errorBanner = "Could not add option: ${e.message}") }
            }
        }
    }

    fun deleteAddonOption(id: String) {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            try {
                SupabaseClient.deleteAddonOption(token, id)
                loadMenuAndAddons()
            } catch (e: Exception) {
                _uiState.update { it.copy(errorBanner = "Could not delete option: ${e.message}") }
            }
        }
    }

    fun loadEndOfDayReport(dateIso: String? = null) {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            _uiState.update { it.copy(eodLoading = true) }
            try {
                val report = SupabaseClient.fetchEndOfDayReport(token, dateIso)
                _uiState.update { it.copy(endOfDayReport = report, eodLoading = false) }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(eodLoading = false, errorBanner = "Report load failed: ${e.message}")
                }
            }
        }
    }

    fun nextSyncStart(): String? = OrderMerge.syncSince(_uiState.value.orders)

    /** Adds new or changed orders to the list and rings for any that just arrived. */
    @Synchronized
    fun applyFullSnapshot(orders: List<RestaurantOrder>, settings: RestaurantSettings? = null) {
        _uiState.update { prev ->
            prev.copy(
                orders = OrderMerge.merge(prev.orders, orders).take(MAX_ORDERS_KEPT),
                settings = settings ?: prev.settings
            )
        }

        val newlyArrivedPending = _uiState.value.orders.filter {
            it.status == "pending" && knownPendingIds.add(it.id)
        }
        evaluateAlarmAndNotification(newlyArrivedPending.firstOrNull())
    }

    fun applyRealtimeOrder(order: RestaurantOrder) {
        applyFullSnapshot(listOf(order))
        clearErrorBanner()
    }

    fun muteCurrentRinging() {
        val pendingIds = _uiState.value.orders
            .filter { it.status == "pending" }
            .map { it.id }
            .toSet()

        _uiState.update { prev ->
            prev.copy(
                mutedPendingIds = prev.mutedPendingIds + pendingIds,
                isRinging = false
            )
        }
        alarmManager.stopRinging()
    }

    fun testRing() {
        alarmManager.playTestRing(_uiState.value.useBuiltInBell)
    }

    fun setUseBuiltInBell(enabled: Boolean) {
        sessionStore.useCounterBellSound = enabled
        _uiState.update { it.copy(useBuiltInBell = enabled) }
        if (_uiState.value.isRinging) {
            alarmManager.stopRinging()
            alarmManager.startRinging(enabled)
        }
    }

    fun setAutoRedirectToAll(enabled: Boolean) {
        sessionStore.autoRedirectToAll = enabled
        _uiState.update { it.copy(autoRedirectToAll = enabled) }
    }

    fun setAutoPrintOnAccept(enabled: Boolean) {
        sessionStore.autoPrintOnAccept = enabled
        _uiState.update { it.copy(autoPrintOnAccept = enabled) }
    }

    fun setPrinter(label: String, macAddress: String?) {
        sessionStore.savedPrinterLabel = label
        sessionStore.selectedPrinterAddress = macAddress
        _uiState.update {
            it.copy(savedPrinterLabel = label, selectedPrinterAddress = macAddress)
        }
    }

    fun printViaBluetoothOrder(order: RestaurantOrder, onResult: (Result<Unit>) -> Unit) {
        val mac = _uiState.value.selectedPrinterAddress ?: return
        scope.launch {
            val bytes = ReceiptPrinter.buildOrderEscPosBytes(order, _uiState.value.settings)
            val res = ReceiptPrinter.printBluetoothEscPos(appContext, mac, bytes)
            if (res.isSuccess && !order.isPrinted) {
                markOrderPrinted(order.id)
            } else if (res.isFailure) {
                _uiState.update {
                    it.copy(errorBanner = "Printer failed: ${res.exceptionOrNull()?.message}")
                }
            }
            onResult(res)
        }
    }

    fun printViaBluetoothTest(onResult: (Result<Unit>) -> Unit) {
        val mac = _uiState.value.selectedPrinterAddress ?: return
        scope.launch {
            val bytes = ReceiptPrinter.buildTestEscPosBytes(_uiState.value.settings)
            val res = ReceiptPrinter.printBluetoothEscPos(appContext, mac, bytes)
            onResult(res)
        }
    }

    fun toggleAcceptingOrders(accepting: Boolean) {
        scope.launch {
            val token = ensureFreshAccessToken() ?: return@launch
            val previous = _uiState.value.settings
            _uiState.update { it.copy(settings = previous.copy(isAcceptingOrders = accepting)) }
            try {
                val updated = SupabaseClient.updateAcceptingOrders(token, accepting)
                _uiState.update { it.copy(settings = updated, errorBanner = null) }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        settings = previous,
                        errorBanner = "Could not update store status: ${e.message}"
                    )
                }
            }
        }
    }

    fun acceptOrder(orderId: String, estimatedMinutes: Int) {
        performOrderMutation(orderId) { token ->
            SupabaseClient.updateOrderStatus(
                accessToken = token,
                orderId = orderId,
                newStatus = "preparing",
                estimatedMinutes = estimatedMinutes
            )
        }
    }

    fun markOrderReady(orderId: String) {
        performOrderMutation(orderId) { token ->
            SupabaseClient.updateOrderStatus(
                accessToken = token,
                orderId = orderId,
                newStatus = "ready"
            )
        }
    }

    fun completeOrder(orderId: String, markPaid: Boolean = true) {
        performOrderMutation(orderId) { token ->
            SupabaseClient.updateOrderStatus(
                accessToken = token,
                orderId = orderId,
                newStatus = "completed",
                paymentStatus = if (markPaid) "paid" else null
            )
        }
    }

    fun markOrderPrinted(orderId: String) {
        performOrderMutation(orderId) { token ->
            SupabaseClient.updateOrderStatus(
                accessToken = token,
                orderId = orderId,
                isPrinted = true
            )
        }
    }

    fun declineOrder(orderId: String, reason: String) {
        performOrderMutation(orderId) { token ->
            SupabaseClient.updateOrderStatus(
                accessToken = token,
                orderId = orderId,
                newStatus = "cancelled",
                cancelReason = reason
            )
        }
    }

    private fun performOrderMutation(
        orderId: String,
        mutation: suspend (accessToken: String) -> RestaurantOrder
    ) {
        scope.launch {
            _uiState.update { it.copy(actionInFlightIds = it.actionInFlightIds + orderId) }
            try {
                val token = ensureFreshAccessToken()
                    ?: throw IllegalStateException("Session expired. Please sign in again.")
                val updated = mutation(token)
                applyRealtimeOrder(updated)
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(errorBanner = "Action failed: ${e.message ?: "Network error"}")
                }
            } finally {
                _uiState.update { it.copy(actionInFlightIds = it.actionInFlightIds - orderId) }
            }
        }
    }

    private fun evaluateAlarmAndNotification(newestPendingOrder: RestaurantOrder?) {
        val state = _uiState.value
        val activePending = state.orders.filter { it.status == "pending" }
        val unmutedPending = activePending.filter { it.id !in state.mutedPendingIds }

        if (unmutedPending.isNotEmpty()) {
            alarmManager.startRinging(state.useBuiltInBell)
            _uiState.update { it.copy(isRinging = true) }
        } else {
            alarmManager.stopRinging()
            _uiState.update { it.copy(isRinging = false) }
        }

        if (activePending.isEmpty()) {
            cancelIncomingNotification()
        } else if (newestPendingOrder != null) {
            postIncomingOrderNotification(newestPendingOrder, activePending.size)
        }
    }

    private fun startMonitorService() {
        val intent = Intent(appContext, OrderMonitorService::class.java)
        ContextCompat.startForegroundService(appContext, intent)
    }

    private fun stopMonitorService() {
        val intent = Intent(appContext, OrderMonitorService::class.java)
        appContext.stopService(intent)
    }

    private fun createNotificationChannels() {
        val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val monitorChannel = NotificationChannel(
            CHANNEL_MONITOR,
            "Live Order Listener",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Keeps the counter device connected for incoming orders."
            setShowBadge(false)
        }

        val incomingChannel = NotificationChannel(
            CHANNEL_INCOMING,
            "New Incoming Orders",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "High-priority alerts when a new customer order arrives."
            enableVibration(true)
            setSound(null, null)
        }

        nm.createNotificationChannel(monitorChannel)
        nm.createNotificationChannel(incomingChannel)
    }

    private fun postIncomingOrderNotification(order: RestaurantOrder, totalPendingCount: Int) {
        try {
            val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val launchIntent = Intent(appContext, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pendingIntent = PendingIntent.getActivity(
                appContext,
                1,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val title = if (totalPendingCount > 1) {
                "$totalPendingCount New Orders Waiting (#${order.orderCode})"
            } else {
                "New Order · ${CanadianFormat.formatCad(order.totalCents)}"
            }
            val body = "${CanadianFormat.orderTypePill(order)} · ${CanadianFormat.paymentMethodPill(order)} · ${order.customerName}"

            val notif = NotificationCompat.Builder(appContext, CHANNEL_INCOMING)
                .setSmallIcon(R.drawable.ic_stat_bell)
                .setContentTitle(title)
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setAutoCancel(true)
                .setOngoing(true)
                .setContentIntent(pendingIntent)
                .setFullScreenIntent(pendingIntent, true)
                .build()

            nm.notify(NOTIF_INCOMING_ID, notif)
        } catch (_: SecurityException) {
        }
    }

    private fun cancelIncomingNotification() {
        val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.cancel(NOTIF_INCOMING_ID)
    }
}
