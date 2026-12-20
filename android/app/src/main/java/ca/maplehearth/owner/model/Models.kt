package ca.maplehearth.owner.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import java.text.NumberFormat
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

@Serializable
data class OrderItemLine(
    @SerialName("menu_item_id") val menuItemId: String? = null,
    val name: String,
    @SerialName("unit_price_cents") val unitPriceCents: Int = 0,
    val quantity: Int = 1,
    @SerialName("line_total_cents") val lineTotalCents: Int = 0,
    val notes: String? = null
)

@Serializable
data class RestaurantOrder(
    val id: String,
    @SerialName("order_code") val orderCode: String,
    @SerialName("order_type") val orderType: String,
    @SerialName("table_number") val tableNumber: String? = null,
    @SerialName("payment_method") val paymentMethod: String,
    @SerialName("payment_status") val paymentStatus: String = "unpaid_counter",
    val status: String,
    @SerialName("customer_name") val customerName: String,
    @SerialName("customer_phone") val customerPhone: String,
    @SerialName("special_instructions") val specialInstructions: String? = null,
    @SerialName("items_json") val itemsJson: List<OrderItemLine> = emptyList(),
    @SerialName("subtotal_cents") val subtotalCents: Int = 0,
    @SerialName("tax_cents") val taxCents: Int = 0,
    @SerialName("total_cents") val totalCents: Int = 0,
    @SerialName("tax_label") val taxLabel: String = "HST (13%)",
    @SerialName("estimated_minutes") val estimatedMinutes: Int? = 20,
    @SerialName("cancel_reason") val cancelReason: String? = null,
    @SerialName("created_at") val createdAt: String,
    @SerialName("accepted_at") val acceptedAt: String? = null,
    @SerialName("ready_at") val readyAt: String? = null,
    @SerialName("completed_at") val completedAt: String? = null
)

@Serializable
data class RestaurantSettings(
    val id: Int = 1,
    val name: String = "Maple & Hearth Bistro",
    val tagline: String = "",
    val address: String = "",
    val phone: String = "",
    val currency: String = "CAD",
    @SerialName("tax_label") val taxLabel: String = "HST (13%)",
    @SerialName("tax_rate_bps") val taxRateBps: Int = 1300,
    val timezone: String = "America/Toronto",
    @SerialName("is_accepting_orders") val isAcceptingOrders: Boolean = true,
    @SerialName("estimated_prep_minutes") val estimatedPrepMinutes: Int = 20
)

@Serializable
data class AuthUser(
    val id: String,
    val email: String? = null
)

@Serializable
data class AuthSession(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("expires_in") val expiresIn: Long = 3600,
    val user: AuthUser? = null
)

@Serializable
data class RealtimeEnvelope(
    val topic: String? = null,
    val event: String? = null,
    val payload: JsonElement? = null,
    val ref: String? = null
)

enum class ConnectionState {
    CONNECTING,
    LIVE,
    SYNCING_POLL,
    DISCONNECTED,
    SIGNED_OUT
}

enum class OrderTab(val label: String) {
    INCOMING("Incoming"),
    PREPARING("Preparing"),
    READY("Ready"),
    DONE("Done")
}

object CanadianFormat {
    private val currencyFormat: NumberFormat
        get() = NumberFormat.getCurrencyInstance(Locale.CANADA)

    private val timeFormatter: DateTimeFormatter = DateTimeFormatter.ofPattern("h:mm a", Locale.CANADA)

    fun formatCad(cents: Int): String {
        return currencyFormat.format(cents / 100.0)
    }

    fun formatLocalTime(isoTimestamp: String?, timezoneId: String = "America/Toronto"): String {
        if (isoTimestamp.isNullOrBlank()) return ""
        return try {
            val instant = Instant.parse(isoTimestamp)
            val zone = ZoneId.of(timezoneId)
            timeFormatter.format(instant.atZone(zone))
        } catch (_: Exception) {
            ""
        }
    }

    fun formatRelativeAge(isoTimestamp: String?): String {
        if (isoTimestamp.isNullOrBlank()) return ""
        return try {
            val created = Instant.parse(isoTimestamp)
            val mins = Duration.between(created, Instant.now()).toMinutes().coerceAtLeast(0)
            when {
                mins < 1 -> "Just now"
                mins < 60 -> "${mins}m ago"
                else -> "${mins / 60}h ${mins % 60}m ago"
            }
        } catch (_: Exception) {
            ""
        }
    }

    fun orderTypeDisplay(order: RestaurantOrder): String {
        return if (order.orderType == "dine_in") {
            if (!order.tableNumber.isNullOrBlank()) "DINE-IN · Table ${order.tableNumber}" else "DINE-IN"
        } else {
            "TAKEAWAY"
        }
    }

    fun paymentMethodDisplay(paymentMethod: String): String {
        return when (paymentMethod) {
            "cash_on_counter" -> "CASH ON COUNTER"
            "card_on_counter" -> "CARD ON COUNTER"
            else -> paymentMethod.uppercase()
        }
    }
}
