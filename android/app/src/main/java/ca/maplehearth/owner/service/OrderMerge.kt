package ca.maplehearth.owner.service

import ca.maplehearth.owner.model.RestaurantOrder
import java.time.Instant
import java.time.OffsetDateTime

object OrderMerge {
    private fun instant(value: String?): Instant = try {
        OffsetDateTime.parse(value.orEmpty()).toInstant()
    } catch (_: Exception) {
        Instant.EPOCH
    }

    /** Adds new or changed orders, newest first, never going back to an older copy. */
    fun merge(current: List<RestaurantOrder>, incoming: List<RestaurantOrder>): List<RestaurantOrder> {
        val byId = current.associateBy { it.id }.toMutableMap()
        for (order in incoming) {
            val old = byId[order.id]
            if (old != null && instant(old.updatedAt).isAfter(instant(order.updatedAt))) continue
            byId[order.id] = order
        }
        return byId.values.sortedByDescending { instant(it.createdAt) }
    }

    /**
     * Where the next check starts. It overlaps by a minute so two orders saved at the same instant
     * can never slip past each other.
     */
    fun syncSince(orders: List<RestaurantOrder>): String? =
        orders.maxOfOrNull { instant(it.updatedAt) }?.minusSeconds(60)?.toString()
}
