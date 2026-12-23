package ca.maplehearth.owner.service

import ca.maplehearth.owner.model.RestaurantOrder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OrderMergeTest {
    private fun order(id: String, created: String, updated: String, status: String = "pending") =
        RestaurantOrder(
            id = id, orderCode = id, orderType = "takeaway", paymentMethod = "cash_on_counter",
            status = status, customerName = "Guest", customerPhone = "6045550100",
            createdAt = "2026-12-23T$created+00:00", updatedAt = "2026-12-23T$updated+00:00"
        )

    @Test
    fun newAndChangedOrdersAreAddedNewestFirst() {
        val current = listOf(order("b", "02:00:00", "02:00:00"), order("a", "01:00:00", "01:00:00"))
        val merged = OrderMerge.merge(
            current,
            listOf(order("a", "01:00:00", "03:00:00", "ready"), order("c", "03:00:00", "03:00:00"))
        )
        assertEquals(listOf("c", "b", "a"), merged.map { it.id })
        assertEquals("ready", merged.last().status)
    }

    @Test
    fun aLateOlderCopyNeverMakesAnAcceptedOrderRingAgain() {
        val current = listOf(order("a", "01:00:00", "01:10:00.5", "preparing"))
        val merged = OrderMerge.merge(current, listOf(order("a", "01:00:00", "01:10:00.25", "pending")))
        assertEquals("preparing", merged.single().status)
    }

    @Test
    fun nextCheckStartsAMinuteBeforeTheNewestChange() {
        assertNull(OrderMerge.syncSince(emptyList()))
        val orders = listOf(order("a", "01:00:00", "05:00:00.1"), order("b", "02:00:00", "05:00:00.12"))
        assertEquals("2026-12-23T04:59:00.120Z", OrderMerge.syncSince(orders))
    }
}
