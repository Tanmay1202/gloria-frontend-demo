package ca.maplehearth.owner.service

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import ca.maplehearth.owner.BuildConfig
import ca.maplehearth.owner.MainActivity
import ca.maplehearth.owner.R
import ca.maplehearth.owner.audio.OrderAlarmManager
import ca.maplehearth.owner.data.SessionStore
import ca.maplehearth.owner.data.SupabaseApiException
import ca.maplehearth.owner.data.SupabaseClient
import ca.maplehearth.owner.model.CanadianFormat
import ca.maplehearth.owner.model.ConnectionState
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

data class OrderUiState(
    val orders: List<RestaurantOrder> = emptyList(),
    val settings: RestaurantSettings = RestaurantSettings(),
    val connectionState: ConnectionState = ConnectionState.CONNECTING,
    val isSignedIn: Boolean = false,
    val isSigningIn: Boolean = false,
    val userEmail: String? = null,
    val isRinging: Boolean = false,
    val mutedPendingIds: Set<String> = emptySet(),
    val useBuiltInBell: Boolean = false,
    val actionInFlightIds: Set<String> = emptySet(),
    val errorBanner: String? = null,
    val signInError: String? = null
)

object OrderHub {
    const val CHANNEL_MONITOR = "maple_hearth_monitor"
    const val CHANNEL_INCOMING = "maple_hearth_incoming_orders"
    const val NOTIF_MONITOR_ID = 101
    const val NOTIF_INCOMING_ID = 202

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
                userEmail = sessionStore.userEmail,
                isSignedIn = sessionStore.hasValidOrRefreshableSession()
            )
        }
        initialized = true
    }

    fun getSessionStore(): SessionStore = sessionStore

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

        if (!sessionStore.manualSignedOut) {
            signIn(BuildConfig.DEMO_OWNER_EMAIL, BuildConfig.DEMO_OWNER_PASSWORD)
        } else {
            _uiState.update {
                it.copy(
                    isSignedIn = false,
                    connectionState = ConnectionState.SIGNED_OUT
                )
            }
        }
    }

    fun signIn(email: String, password: String) {
        if (_uiState.value.isSigningIn) return
        _uiState.update { it.copy(isSigningIn = true, signInError = null, errorBanner = null) }

        scope.launch {
            try {
                val session = SupabaseClient.signInWithPassword(email, password)
                sessionStore.saveSession(session, email.trim())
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
        alarmManager.stopRinging()
        cancelIncomingNotification()
        knownPendingIds.clear()
        sessionStore.clearSession(markManualSignOut = true)
        _uiState.update {
            OrderUiState(
                isSignedIn = false,
                connectionState = ConnectionState.SIGNED_OUT,
                useBuiltInBell = sessionStore.useCounterBellSound
            )
        }
    }

    fun updateConnectionState(state: ConnectionState) {
        _uiState.update { it.copy(connectionState = state) }
    }

    fun clearErrorBanner() {
        _uiState.update { it.copy(errorBanner = null) }
    }

    suspend fun ensureFreshAccessToken(): String? {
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
                // Re-authenticate silently if demo account was active; otherwise sign out
                if (!sessionStore.manualSignedOut &&
                    sessionStore.userEmail == BuildConfig.DEMO_OWNER_EMAIL
                ) {
                    try {
                        val reauth = SupabaseClient.signInWithPassword(
                            BuildConfig.DEMO_OWNER_EMAIL,
                            BuildConfig.DEMO_OWNER_PASSWORD
                        )
                        sessionStore.saveSession(reauth, BuildConfig.DEMO_OWNER_EMAIL)
                        return reauth.accessToken
                    } catch (_: Exception) {
                    }
                }
                null
            } else {
                current
            }
        } catch (_: Exception) {
            current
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

    fun applyFullSnapshot(orders: List<RestaurantOrder>, settings: RestaurantSettings? = null) {
        val sorted = orders.sortedByDescending { it.createdAt }
        val newlyArrivedPending = mutableListOf<RestaurantOrder>()

        for (order in sorted) {
            if (order.status == "pending" && order.id !in knownPendingIds) {
                knownPendingIds.add(order.id)
                newlyArrivedPending.add(order)
            }
        }

        _uiState.update { prev ->
            prev.copy(
                orders = sorted,
                settings = settings ?: prev.settings
            )
        }

        evaluateAlarmAndNotification(newlyArrivedPending.firstOrNull())
    }

    fun applyRealtimeOrder(order: RestaurantOrder) {
        val isBrandNewPending = order.status == "pending" && order.id !in knownPendingIds
        if (order.status == "pending") {
            knownPendingIds.add(order.id)
        }

        _uiState.update { prev ->
            val without = prev.orders.filterNot { it.id == order.id }
            val updated = (listOf(order) + without).sortedByDescending { it.createdAt }
            prev.copy(orders = updated, errorBanner = null)
        }

        evaluateAlarmAndNotification(if (isBrandNewPending) order else null)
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

    fun markOrderPaid(order: RestaurantOrder) {
        performOrderMutation(order.id) { token ->
            SupabaseClient.updateOrderStatus(
                accessToken = token,
                orderId = order.id,
                newStatus = order.status,
                paymentStatus = "paid"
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
            setSound(null, null) // OrderAlarmManager handles continuous alarm audio cleanly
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
                "$totalPendingCount New Orders Waiting (${order.orderCode})"
            } else {
                "New Order ${order.orderCode} · ${CanadianFormat.formatCad(order.totalCents)}"
            }
            val body = "${CanadianFormat.orderTypeDisplay(order)} · ${CanadianFormat.paymentMethodDisplay(order.paymentMethod)} · ${order.customerName}"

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
            // POST_NOTIFICATIONS not granted yet; in-app ringing still functions
        }
    }

    private fun cancelIncomingNotification() {
        val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.cancel(NOTIF_INCOMING_ID)
    }
}
