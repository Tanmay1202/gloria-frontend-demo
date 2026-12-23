package ca.maplehearth.owner.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

@Serializable
data class OrderItemAddon(
    @SerialName("option_id") val optionId: String? = null,
    @SerialName("group_name") val groupName: String = "",
    @SerialName("option_name") val optionName: String = "",
    @SerialName("price_cents") val priceCents: Int = 0
)

@Serializable
data class OrderItemLine(
    @SerialName("menu_item_id") val menuItemId: String? = null,
    val name: String,
    @SerialName("unit_price_cents") val unitPriceCents: Int = 0,
    val quantity: Int = 1,
    @SerialName("line_total_cents") val lineTotalCents: Int = 0,
    val notes: String? = null,
    val addons: List<OrderItemAddon> = emptyList()
)

@Serializable
data class RestaurantOrder(
    val id: String,
    @SerialName("order_code") val orderCode: String,
    @SerialName("order_type") val orderType: String,
    @SerialName("table_number") val tableNumber: String? = null,
    @SerialName("delivery_address") val deliveryAddress: String? = null,
    @SerialName("delivery_instructions") val deliveryInstructions: String? = null,
    @SerialName("delivery_fee_cents") val deliveryFeeCents: Int = 0,
    @SerialName("payment_method") val paymentMethod: String,
    @SerialName("payment_status") val paymentStatus: String = "unpaid_counter",
    val status: String,
    @SerialName("customer_name") val customerName: String,
    @SerialName("customer_phone") val customerPhone: String,
    @SerialName("customer_email") val customerEmail: String? = null,
    @SerialName("fulfillment_label") val fulfillmentLabel: String = "ASAP",
    @SerialName("is_printed") val isPrinted: Boolean = false,
    @SerialName("party_size") val partySize: Int? = null,
    @SerialName("customer_order_number") val customerOrderNumber: Int = 1,
    @SerialName("special_instructions") val specialInstructions: String? = null,
    @SerialName("items_json") val itemsJson: List<OrderItemLine> = emptyList(),
    @SerialName("subtotal_cents") val subtotalCents: Int = 0,
    @SerialName("discount_cents") val discountCents: Int = 0,
    @SerialName("applied_offer_title") val appliedOfferTitle: String? = null,
    @SerialName("tax_cents") val taxCents: Int = 0,
    @SerialName("total_cents") val totalCents: Int = 0,
    @SerialName("tax_label") val taxLabel: String = "GST (5%)",
    @SerialName("estimated_minutes") val estimatedMinutes: Int? = 20,
    @SerialName("cancel_reason") val cancelReason: String? = null,
    @SerialName("created_at") val createdAt: String,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("accepted_at") val acceptedAt: String? = null,
    @SerialName("ready_at") val readyAt: String? = null,
    @SerialName("completed_at") val completedAt: String? = null
)

@Serializable
data class RestaurantSettings(
    val id: Int = 1,
    val name: String = "Schnitzelz",
    val tagline: String = "",
    val address: String = "",
    val phone: String = "",
    val currency: String = "CAD",
    @SerialName("tax_label") val taxLabel: String = "GST (5%)",
    @SerialName("tax_rate_bps") val taxRateBps: Int = 500,
    val timezone: String = "America/Vancouver",
    @SerialName("is_accepting_orders") val isAcceptingOrders: Boolean = true,
    @SerialName("estimated_prep_minutes") val estimatedPrepMinutes: Int = 20
)

@Serializable
data class MenuItemRow(
    val id: String,
    val category: String,
    val name: String,
    val description: String = "",
    @SerialName("price_cents") val priceCents: Int = 0,
    @SerialName("is_available") val isAvailable: Boolean = true,
    @SerialName("addon_group_ids") val addonGroupIds: List<String> = emptyList(),
    @SerialName("sort_order") val sortOrder: Int = 0
)

@Serializable
data class AddonGroupRow(
    val id: String,
    val name: String,
    @SerialName("selection_type") val selectionType: String = "multiple",
    @SerialName("is_available") val isAvailable: Boolean = true,
    @SerialName("sort_order") val sortOrder: Int = 0
)

@Serializable
data class AddonOptionRow(
    val id: String,
    @SerialName("group_id") val groupId: String,
    val name: String,
    @SerialName("price_cents") val priceCents: Int = 0,
    @SerialName("is_available") val isAvailable: Boolean = true,
    @SerialName("sort_order") val sortOrder: Int = 0
)

@Serializable
data class EndOfDayReport(
    @SerialName("report_date") val reportDate: String = "",
    val timezone: String = "America/Vancouver",
    @SerialName("is_accepting_orders") val isAcceptingOrders: Boolean = true,
    @SerialName("sales_cents") val salesCents: Long = 0,
    @SerialName("subtotal_cents") val subtotalCents: Long = 0,
    @SerialName("tax_cents") val taxCents: Long = 0,
    @SerialName("order_count") val orderCount: Int = 0,
    @SerialName("cash_cents") val cashCents: Long = 0,
    @SerialName("card_cents") val cardCents: Long = 0,
    @SerialName("pickup_count") val pickupCount: Int = 0,
    @SerialName("dine_in_count") val dineInCount: Int = 0,
    @SerialName("delivery_count") val deliveryCount: Int = 0,
    @SerialName("delivery_fees_cents") val deliveryFeesCents: Long = 0,
    @SerialName("tips_cents") val tipsCents: Long = 0,
    @SerialName("other_fees_cents") val otherFeesCents: Long = 0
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

enum class GloriaOrderTab(val label: String) {
    ALL("All"),
    IN_PROGRESS("In progress"),
    READY("Ready")
}

object CanadianFormat {
    private val currencyFormat: NumberFormat
        get() = NumberFormat.getCurrencyInstance(Locale.CANADA)

    private val gloriaDateFormatter: DateTimeFormatter =
        DateTimeFormatter.ofPattern("EEE dd MMM - hh:mma", Locale.CANADA)

    private val dayHeaderFormatter: DateTimeFormatter =
        DateTimeFormatter.ofPattern("dd MMM", Locale.CANADA)

    fun formatCad(cents: Int): String = currencyFormat.format(cents / 100.0)

    fun formatPlainAmount(cents: Long): String = String.format(Locale.CANADA, "%.2f", cents / 100.0)

    fun formatPlainAmount(cents: Int): String = String.format(Locale.CANADA, "%.2f", cents / 100.0)

    fun formatGloriaDateTime(isoTimestamp: String?, timezoneId: String = "America/Vancouver"): String {
        if (isoTimestamp.isNullOrBlank()) return ""
        return try {
            val instant = Instant.parse(isoTimestamp)
            val zone = ZoneId.of(timezoneId)
            gloriaDateFormatter.format(instant.atZone(zone))
                .replace("a.m.", "AM")
                .replace("p.m.", "PM")
                .replace("am", "AM")
                .replace("pm", "PM")
        } catch (_: Exception) {
            ""
        }
    }

    fun isToday(isoTimestamp: String?, timezoneId: String = "America/Vancouver"): Boolean {
        if (isoTimestamp.isNullOrBlank()) return true
        return try {
            val zone = ZoneId.of(timezoneId)
            val d = Instant.parse(isoTimestamp).atZone(zone).toLocalDate()
            d == LocalDate.now(zone)
        } catch (_: Exception) {
            true
        }
    }

    fun formatShortDate(dateIso: String): String {
        return try {
            val d = LocalDate.parse(dateIso)
            val today = LocalDate.now()
            if (d == today) "Today" else dayHeaderFormatter.format(d)
        } catch (_: Exception) {
            dateIso
        }
    }

    fun formatCountdownMmSs(createdAtIso: String?, windowMinutes: Int = 4): String {
        if (createdAtIso.isNullOrBlank()) return "03:59"
        return try {
            val createdMs = Instant.parse(createdAtIso).toEpochMilli()
            val elapsedSec = ((System.currentTimeMillis() - createdMs) / 1000L).coerceAtLeast(0L)
            val remaining = ((windowMinutes * 60L) - elapsedSec).coerceAtLeast(0L)
            String.format(Locale.CANADA, "%02d:%02d", remaining / 60L, remaining % 60L)
        } catch (_: Exception) {
            "03:59"
        }
    }

    fun orderTypePill(order: RestaurantOrder): String {
        return when (order.orderType) {
            "dine_in" -> {
                if (!order.tableNumber.isNullOrBlank()) "DINE-IN · TABLE ${order.tableNumber}".uppercase()
                else "DINE-IN"
            }
            "delivery" -> "DELIVERY"
            else -> "PICKUP"
        }
    }

    fun paymentMethodPill(order: RestaurantOrder): String {
        val suffix = when (order.orderType) {
            "delivery" -> "ON DELIVERY"
            "dine_in" -> "AT COUNTER"
            else -> "AT PICKUP COUNTER"
        }
        return when (order.paymentMethod) {
            "cash_on_counter" -> "CASH $suffix"
            "card_on_counter" -> "CARD $suffix"
            else -> order.paymentMethod.uppercase()
        }
    }
}
