package ca.maplehearth.owner

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.core.content.ContextCompat
import ca.maplehearth.owner.service.OrderHub
import ca.maplehearth.owner.ui.MapleHearthTheme
import ca.maplehearth.owner.ui.OrderDashboardScreen
import ca.maplehearth.owner.ui.SignInScreen

class MainActivity : ComponentActivity() {
    private val notificationPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ ->
        // Order listener still operates cleanly even if notification permission is declined
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }

        OrderHub.init(applicationContext)
        requestNotificationPermissionIfNeeded()
        OrderHub.autoConnectIfNeeded()

        setContent {
            MapleHearthTheme {
                val uiState by OrderHub.uiState.collectAsState()

                if (!uiState.isSignedIn) {
                    SignInScreen(
                        isSigningIn = uiState.isSigningIn,
                        errorMessage = uiState.signInError,
                        onSignIn = { email, password ->
                            OrderHub.signIn(email, password)
                        }
                    )
                } else {
                    OrderDashboardScreen(
                        state = uiState,
                        onAcceptOrder = { id, mins -> OrderHub.acceptOrder(id, mins) },
                        onMarkReady = { id -> OrderHub.markOrderReady(id) },
                        onCompleteOrder = { id -> OrderHub.completeOrder(id, markPaid = true) },
                        onMarkPaidOnly = { order -> OrderHub.markOrderPaid(order) },
                        onDeclineOrder = { id, reason -> OrderHub.declineOrder(id, reason) },
                        onMuteRinging = { OrderHub.muteCurrentRinging() },
                        onTestRing = { OrderHub.testRing() },
                        onToggleAcceptingOrders = { accepting -> OrderHub.toggleAcceptingOrders(accepting) },
                        onToggleBuiltInBell = { enabled -> OrderHub.setUseBuiltInBell(enabled) },
                        onRefreshNow = { OrderHub.syncNow() },
                        onDismissError = { OrderHub.clearErrorBanner() },
                        onSignOut = { OrderHub.signOut() }
                    )
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (OrderHub.uiState.value.isSignedIn) {
            OrderHub.syncNow()
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }
}
