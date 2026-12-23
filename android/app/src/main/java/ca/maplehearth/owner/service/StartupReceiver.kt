package ca.maplehearth.owner.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Starts listening for orders again after the device restarts or the app is updated. */
class StartupReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED &&
            intent.action != Intent.ACTION_MY_PACKAGE_REPLACED
        ) return
        OrderHub.init(context.applicationContext)
        OrderHub.autoConnectIfNeeded()
    }
}
