package ca.maplehearth.owner.service

import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import ca.maplehearth.owner.MainActivity
import ca.maplehearth.owner.R
import ca.maplehearth.owner.data.SupabaseClient
import ca.maplehearth.owner.data.SupabaseRealtimeSocket
import ca.maplehearth.owner.model.ConnectionState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

private const val FULL_SYNC_MS = 30 * 60_000L
private const val OFFLINE_ALERT_MS = 2 * 60_000L

class OrderMonitorService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private var realtimeSocket: SupabaseRealtimeSocket? = null
    private var reconnectJob: Job? = null
    private var syncLoopJob: Job? = null
    private var lastConnectedToken: String? = null

    override fun onCreate() {
        super.onCreate()
        OrderHub.init(applicationContext)
        acquireLocks()
        promoteToForeground()
        startRealtimeAndSync()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        promoteToForeground()
        return START_STICKY
    }

    override fun onDestroy() {
        reconnectJob?.cancel()
        syncLoopJob?.cancel()
        realtimeSocket?.disconnect()
        serviceScope.cancel()
        releaseLocks()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun promoteToForeground() {
        val openAppIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val brandName = OrderHub.uiState.value.settings.name.ifBlank { "Schnitzelz" }
        val notification = NotificationCompat.Builder(this, OrderHub.CHANNEL_MONITOR)
            .setSmallIcon(R.drawable.ic_stat_bell)
            .setContentTitle("$brandName · Listening for Orders")
            .setContentText("Counter device connected to live order queue")
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(pendingIntent)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                OrderHub.NOTIF_MONITOR_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(OrderHub.NOTIF_MONITOR_ID, notification)
        }
    }

    private fun startRealtimeAndSync() {
        realtimeSocket = SupabaseRealtimeSocket(
            scope = serviceScope,
            onConnectionState = { state -> OrderHub.updateConnectionState(state) },
            onSubscribed = { OrderHub.syncNow() },
            onOrderEvent = { _, order -> OrderHub.applyRealtimeOrder(order) },
            onDisconnected = { scheduleReconnect() }
        )

        serviceScope.launch {
            val token = OrderHub.ensureFreshAccessToken()
            if (token != null) {
                lastConnectedToken = token
                realtimeSocket?.connect(token)
            } else {
                OrderHub.updateConnectionState(ConnectionState.DISCONNECTED)
            }
        }

        // Safety-net sync loop: keeps orders accurate if socket blips & refreshes JWT proactively
        syncLoopJob = serviceScope.launch {
            var lastGoodSync = SystemClock.elapsedRealtime()
            var lastFullSync = 0L
            while (isActive) {
                var synced = false
                val token = OrderHub.ensureFreshAccessToken()
                if (token != null) {
                    if (lastConnectedToken != null && token != lastConnectedToken) {
                        lastConnectedToken = token
                        realtimeSocket?.updateAccessToken(token)
                    } else if (lastConnectedToken == null) {
                        lastConnectedToken = token
                        realtimeSocket?.connect(token)
                    }

                    try {
                        val now = SystemClock.elapsedRealtime()
                        val since = OrderHub.nextSyncStart()
                        val full = lastFullSync == 0L || now - lastFullSync > FULL_SYNC_MS
                        val orders = if (full || since == null) {
                            SupabaseClient.fetchOrders(token)
                        } else {
                            SupabaseClient.fetchOrdersSince(token, since)
                        }
                        val settings = SupabaseClient.fetchRestaurantSettings(token)
                        OrderHub.applyFullSnapshot(orders, settings)
                        if (full) lastFullSync = now
                        synced = true
                    } catch (_: Exception) {
                        if (OrderHub.uiState.value.connectionState != ConnectionState.LIVE) {
                            OrderHub.updateConnectionState(ConnectionState.DISCONNECTED)
                        }
                    }
                }
                if (synced) {
                    lastGoodSync = SystemClock.elapsedRealtime()
                    OrderHub.setProblemAlert(null)
                } else if (SystemClock.elapsedRealtime() - lastGoodSync > OFFLINE_ALERT_MS) {
                    OrderHub.setProblemAlert("No connection for 2 minutes. Check the Wi-Fi or mobile data.")
                }
                val intervalMs = if (OrderHub.uiState.value.connectionState == ConnectionState.LIVE) {
                    20_000L
                } else {
                    8_000L
                }
                delay(intervalMs)
            }
        }
    }

    private fun scheduleReconnect() {
        if (reconnectJob?.isActive == true) return
        reconnectJob = serviceScope.launch {
            delay(4_000L)
            val token = OrderHub.ensureFreshAccessToken() ?: return@launch
            lastConnectedToken = token
            realtimeSocket?.connect(token)
        }
    }

    @Suppress("DEPRECATION")
    private fun acquireLocks() {
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "MapleHearthOwner::OrderMonitorWakeLock"
            ).apply {
                setReferenceCounted(false)
                acquire()
            }

            val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                WifiManager.WIFI_MODE_FULL_LOW_LATENCY
            } else {
                WifiManager.WIFI_MODE_FULL_HIGH_PERF
            }
            wifiLock = wm.createWifiLock(mode, "MapleHearthOwner::OrderMonitorWifiLock").apply {
                setReferenceCounted(false)
                acquire()
            }
        } catch (_: Exception) {
        }
    }

    private fun releaseLocks() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {
        }
        try {
            if (wifiLock?.isHeld == true) wifiLock?.release()
        } catch (_: Exception) {
        }
    }
}
