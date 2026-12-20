package ca.maplehearth.owner.data

import android.content.Context
import ca.maplehearth.owner.model.AuthSession

class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("maple_hearth_owner_prefs", Context.MODE_PRIVATE)

    var accessToken: String?
        get() = prefs.getString("access_token", null)
        private set(value) = prefs.edit().putString("access_token", value).apply()

    var refreshToken: String?
        get() = prefs.getString("refresh_token", null)
        private set(value) = prefs.edit().putString("refresh_token", value).apply()

    var expiresAtEpochSec: Long
        get() = prefs.getLong("expires_at", 0L)
        private set(value) = prefs.edit().putLong("expires_at", value).apply()

    var userEmail: String?
        get() = prefs.getString("user_email", null)
        private set(value) = prefs.edit().putString("user_email", value).apply()

    var manualSignedOut: Boolean
        get() = prefs.getBoolean("manual_signed_out", false)
        set(value) = prefs.edit().putBoolean("manual_signed_out", value).apply()

    var useCounterBellSound: Boolean
        get() = prefs.getBoolean("use_counter_bell", false)
        set(value) = prefs.edit().putBoolean("use_counter_bell", value).apply()

    var autoRedirectToAll: Boolean
        get() = prefs.getBoolean("auto_redirect_all", true)
        set(value) = prefs.edit().putBoolean("auto_redirect_all", value).apply()

    var autoPrintOnAccept: Boolean
        get() = prefs.getBoolean("auto_print_on_accept", false)
        set(value) = prefs.edit().putBoolean("auto_print_on_accept", value).apply()

    var selectedPrinterAddress: String?
        get() = prefs.getString("selected_printer_address", null)
        set(value) = prefs.edit().putString("selected_printer_address", value).apply()

    var savedPrinterLabel: String
        get() = prefs.getString("saved_printer_label", "Android System Print / Save PDF")
            ?: "Android System Print / Save PDF"
        set(value) = prefs.edit().putString("saved_printer_label", value).apply()

    fun saveSession(session: AuthSession, fallbackEmail: String? = null) {
        val nowSec = System.currentTimeMillis() / 1000L
        prefs.edit()
            .putString("access_token", session.accessToken)
            .putString("refresh_token", session.refreshToken)
            .putLong("expires_at", nowSec + session.expiresIn)
            .putString("user_email", session.user?.email ?: fallbackEmail ?: userEmail)
            .putBoolean("manual_signed_out", false)
            .apply()
    }

    fun clearSession(markManualSignOut: Boolean) {
        prefs.edit()
            .remove("access_token")
            .remove("refresh_token")
            .remove("expires_at")
            .remove("user_email")
            .putBoolean("manual_signed_out", markManualSignOut)
            .apply()
    }

    fun hasValidOrRefreshableSession(): Boolean {
        return !accessToken.isNullOrBlank() && !refreshToken.isNullOrBlank()
    }

    fun needsRefresh(): Boolean {
        val nowSec = System.currentTimeMillis() / 1000L
        return expiresAtEpochSec - nowSec < 600L
    }
}
