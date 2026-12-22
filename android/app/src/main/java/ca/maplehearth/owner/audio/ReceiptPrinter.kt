package ca.maplehearth.owner.audio

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.ContextCompat
import ca.maplehearth.owner.model.CanadianFormat
import ca.maplehearth.owner.model.EndOfDayReport
import ca.maplehearth.owner.model.RestaurantOrder
import ca.maplehearth.owner.model.RestaurantSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.util.UUID

data class PairedPrinter(val name: String, val address: String)

object ReceiptPrinter {
    private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

    fun hasBluetoothPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.BLUETOOTH_CONNECT
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    @SuppressLint("MissingPermission")
    fun getPairedBluetoothDevices(context: Context): List<PairedPrinter> {
        if (!hasBluetoothPermission(context)) return emptyList()
        return try {
            val bm = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val adapter = bm?.adapter ?: return emptyList()
            adapter.bondedDevices
                .orEmpty()
                .map { PairedPrinter(name = it.name ?: "Bluetooth Device", address = it.address) }
                .sortedBy { it.name.lowercase() }
        } catch (_: Exception) {
            emptyList()
        }
    }

    @SuppressLint("MissingPermission")
    suspend fun printBluetoothEscPos(
        context: Context,
        macAddress: String,
        escPosBytes: ByteArray
    ): Result<Unit> = withContext(Dispatchers.IO) {
        if (!hasBluetoothPermission(context)) {
            return@withContext Result.failure(SecurityException("Bluetooth permission not granted"))
        }
        try {
            val bm = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val adapter = bm?.adapter ?: return@withContext Result.failure(IllegalStateException("Bluetooth unavailable"))
            if (!adapter.isEnabled) {
                return@withContext Result.failure(IllegalStateException("Bluetooth is turned off"))
            }
            val device = adapter.getRemoteDevice(macAddress)
            val socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
            socket.use { s ->
                s.connect()
                val out = s.outputStream
                out.write(escPosBytes)
                out.flush()
            }
            Result.success(Unit)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    fun buildOrderEscPosBytes(order: RestaurantOrder, settings: RestaurantSettings): ByteArray {
        val buf = ByteArrayOutputStream()
        fun writeRaw(vararg bytes: Int) {
            bytes.forEach { buf.write(it) }
        }
        fun line(text: String) {
            buf.write((text + "\n").toByteArray(Charsets.US_ASCII))
        }

        writeRaw(0x1B, 0x40) // Initialize
        writeRaw(0x1B, 0x61, 0x01) // Center
        writeRaw(0x1D, 0x21, 0x11) // Double width+height
        line(settings.name)
        writeRaw(0x1D, 0x21, 0x00) // Normal size
        if (settings.address.isNotBlank()) line(settings.address)
        if (settings.phone.isNotBlank()) line(settings.phone)
        line("--------------------------------")
        line(CanadianFormat.orderTypePill(order))
        line(CanadianFormat.paymentMethodPill(order))
        line("--------------------------------")

        writeRaw(0x1B, 0x61, 0x00) // Left align
        line("ID: ${order.orderCode}")
        line("Placed: ${CanadianFormat.formatGloriaDateTime(order.createdAt, settings.timezone)}")
        line("Fulfill: ${order.fulfillmentLabel}")
        line("Customer: ${order.customerName}")
        line("Phone: ${order.customerPhone}")
        if (order.orderType == "delivery" && !order.deliveryAddress.isNullOrBlank()) {
            line("Deliver To: ${order.deliveryAddress}")
        }
        if (!order.deliveryInstructions.isNullOrBlank()) {
            line("Driver Note: ${order.deliveryInstructions}")
        }
        if (!order.specialInstructions.isNullOrBlank()) {
            line("Note: ${order.specialInstructions}")
        }
        line("--------------------------------")
        order.itemsJson.forEach { item ->
            val left = "${item.quantity}x ${item.name}"
            val right = CanadianFormat.formatPlainAmount(item.unitPriceCents * item.quantity)
            line(padRow(left, right))
            item.addons.forEach { a ->
                val aPrice = if (a.priceCents > 0) "+${CanadianFormat.formatPlainAmount(a.priceCents * item.quantity)}" else ""
                line(padRow("  ${a.groupName}: ${a.optionName}", aPrice))
            }
            if (!item.notes.isNullOrBlank()) {
                line("  Note: ${item.notes}")
            }
        }
        line("--------------------------------")
        line(padRow("Sub-Total:", CanadianFormat.formatCad(order.subtotalCents)))
        if (order.discountCents > 0) {
            line(padRow(order.appliedOfferTitle ?: "Discount:", "-${CanadianFormat.formatCad(order.discountCents)}"))
        }
        if (order.orderType == "delivery") {
            val feeStr = if (order.deliveryFeeCents > 0) CanadianFormat.formatCad(order.deliveryFeeCents) else "FREE"
            line(padRow("Delivery Fee:", feeStr))
        }
        line(padRow("${order.taxLabel}:", CanadianFormat.formatCad(order.taxCents)))
        writeRaw(0x1B, 0x45, 0x01) // Bold on
        line(padRow("TOTAL (CAD):", CanadianFormat.formatCad(order.totalCents)))
        writeRaw(0x1B, 0x45, 0x00) // Bold off
        line("")
        line("")
        writeRaw(0x1D, 0x56, 0x41, 0x10) // Feed and partial cut
        return buf.toByteArray()
    }

    fun buildTestEscPosBytes(settings: RestaurantSettings): ByteArray {
        val buf = ByteArrayOutputStream()
        buf.write(byteArrayOf(0x1B, 0x40))
        buf.write(byteArrayOf(0x1B, 0x61, 0x01))
        buf.write("${settings.name}\n".toByteArray(Charsets.US_ASCII))
        buf.write("Test Receipt OK\n".toByteArray(Charsets.US_ASCII))
        buf.write("Bluetooth Thermal Printer Ready\n\n\n".toByteArray(Charsets.US_ASCII))
        buf.write(byteArrayOf(0x1D, 0x56, 0x41, 0x10))
        return buf.toByteArray()
    }

    private fun padRow(left: String, right: String, width: Int = 32): String {
        if (right.isBlank()) return left
        val spaces = (width - left.length - right.length).coerceAtLeast(1)
        return left.take((width - right.length - 1).coerceAtLeast(1)) + " ".repeat(spaces) + right
    }

    fun printOrder(activity: Activity, order: RestaurantOrder, settings: RestaurantSettings) {
        val tz = settings.timezone
        val itemsHtml = order.itemsJson.joinToString("\n") { line ->
            val addonsHtml = line.addons.joinToString("\n") { addon ->
                val priceTag = if (addon.priceCents > 0) {
                    "+${CanadianFormat.formatPlainAmount(addon.priceCents * line.quantity)}"
                } else ""
                """<div class="addon"><span>${esc(addon.groupName)}: ${esc(addon.optionName)}</span><span>$priceTag</span></div>"""
            }
            val noteHtml = if (!line.notes.isNullOrBlank()) {
                """<div class="note">Note: ${esc(line.notes)}</div>"""
            } else ""

            """
            <div class="item">
              <div class="row">
                <span><b>${line.quantity} x</b> ${esc(line.name)}</span>
                <span>${CanadianFormat.formatPlainAmount(line.unitPriceCents * line.quantity)}</span>
              </div>
              $addonsHtml
              $noteHtml
            </div>
            """.trimIndent()
        }

        val html = """
            <!doctype html>
            <html>
            <head>
              <meta charset="utf-8" />
              <style>
                body { font-family: monospace; color: #111; margin: 12px; font-size: 13px; }
                .center { text-align: center; }
                .hr { border-top: 1px dashed #444; margin: 10px 0; }
                .pill { display: inline-block; border: 1px solid #111; padding: 2px 6px; font-weight: bold; font-size: 11px; margin: 2px; }
                .row { display: flex; justify-content: space-between; margin: 2px 0; }
                .item { margin-bottom: 8px; }
                .addon { display: flex; justify-content: space-between; padding-left: 16px; font-size: 11px; color: #333; }
                .note { padding-left: 16px; font-size: 11px; font-style: italic; }
                .total { font-size: 16px; font-weight: bold; margin-top: 4px; }
              </style>
            </head>
            <body>
              <div class="center">
                <h2 style="margin:0">${esc(settings.name)}</h2>
                <div>${esc(settings.address)}</div>
                <div>${esc(settings.phone)}</div>
                <div style="margin-top:6px;">
                  <span class="pill">${esc(CanadianFormat.orderTypePill(order))}</span>
                  <span class="pill">${esc(CanadianFormat.paymentMethodPill(order))}</span>
                </div>
              </div>
              <div class="hr"></div>
              <div class="row"><span>ID:</span><b>${esc(order.orderCode)}</b></div>
              <div class="row"><span>Placed on:</span><span>${esc(CanadianFormat.formatGloriaDateTime(order.createdAt, tz))}</span></div>
              <div class="row"><span>Fulfillment:</span><span>${esc(order.fulfillmentLabel)}</span></div>
              <div class="hr"></div>
              <div><b>${esc(order.customerName)}</b> ${if (order.customerOrderNumber <= 1) "(1st order)" else "(Order #${order.customerOrderNumber})"}</div>
              <div>${esc(order.customerPhone)}</div>
              ${if (!order.customerEmail.isNullOrBlank()) "<div>${esc(order.customerEmail)}</div>" else ""}
              ${if (order.orderType == "delivery" && !order.deliveryAddress.isNullOrBlank()) "<div style='margin-top:4px'><b>Deliver To:</b> ${esc(order.deliveryAddress)}</div>" else ""}
              ${if (!order.deliveryInstructions.isNullOrBlank()) "<div><b>Driver Note:</b> ${esc(order.deliveryInstructions)}</div>" else ""}
              ${if (!order.specialInstructions.isNullOrBlank()) "<div style='margin-top:4px'><b>Note:</b> ${esc(order.specialInstructions)}</div>" else ""}
              <div class="hr"></div>
              $itemsHtml
              <div class="hr"></div>
              <div class="row"><span>Sub-Total:</span><span>${esc(CanadianFormat.formatCad(order.subtotalCents))}</span></div>
              ${if (order.discountCents > 0) "<div class='row'><span>${esc(order.appliedOfferTitle ?: "Discount")}:</span><span>-${esc(CanadianFormat.formatCad(order.discountCents))}</span></div>" else ""}
              ${if (order.orderType == "delivery") "<div class='row'><span>Delivery Fee:</span><span>${if (order.deliveryFeeCents > 0) esc(CanadianFormat.formatCad(order.deliveryFeeCents)) else "FREE"}</span></div>" else ""}
              <div class="row"><span>${esc(order.taxLabel)}:</span><span>${esc(CanadianFormat.formatCad(order.taxCents))}</span></div>
              <div class="row total"><span>Total (CAD):</span><span>${esc(CanadianFormat.formatCad(order.totalCents))}</span></div>
            </body>
            </html>
        """.trimIndent()

        printHtml(activity, "Order_${order.orderCode}", html)
    }

    fun printTestReceipt(activity: Activity, settings: RestaurantSettings) {
        val html = """
            <!doctype html>
            <html>
            <head><meta charset="utf-8" /><style>body{font-family:monospace;padding:16px;text-align:center}</style></head>
            <body>
              <h2>${esc(settings.name)}</h2>
              <p>${esc(settings.address)}</p>
              <hr/>
              <p><b>TEST RECEIPT OK</b></p>
              <p>Android System Print / Save PDF is working properly.</p>
            </body>
            </html>
        """.trimIndent()
        printHtml(activity, "Test_Receipt", html)
    }

    fun printEndOfDay(activity: Activity, report: EndOfDayReport, settings: RestaurantSettings) {
        val html = """
            <!doctype html>
            <html>
            <head>
              <meta charset="utf-8" />
              <style>
                body { font-family: monospace; color: #111; margin: 14px; font-size: 13px; }
                .row { display: flex; justify-content: space-between; margin: 4px 0; }
                .hr { border-top: 1px dashed #444; margin: 10px 0; }
              </style>
            </head>
            <body>
              <h2 style="margin:0;text-align:center">${esc(settings.name)}</h2>
              <p style="text-align:center;margin:4px 0">End of Day Report — ${esc(report.reportDate)}</p>
              <div class="hr"></div>
              <div class="row"><b>Sales (CAD):</b><b>$${CanadianFormat.formatPlainAmount(report.salesCents)}</b></div>
              <div class="row"><span>Online orders:</span><span>${report.orderCount}</span></div>
              <div class="hr"></div>
              <div class="row"><span>Sub-Totals (CAD):</span><span>$${CanadianFormat.formatPlainAmount(report.subtotalCents)}</span></div>
              <div class="row"><span>Tax Included (${esc(settings.taxLabel)}):</span><span>$${CanadianFormat.formatPlainAmount(report.taxCents)}</span></div>
              <div class="row"><span>Cash at Counter:</span><span>$${CanadianFormat.formatPlainAmount(report.cashCents)}</span></div>
              <div class="row"><span>Card at Counter:</span><span>$${CanadianFormat.formatPlainAmount(report.cardCents)}</span></div>
              <div class="row"><span>Pickup orders:</span><span>${report.pickupCount}</span></div>
              <div class="row"><span>Dine-In orders:</span><span>${report.dineInCount}</span></div>
              <div class="row"><span>Delivery orders:</span><span>${report.deliveryCount}</span></div>
              <div class="row"><span>Delivery fees:</span><span>$${CanadianFormat.formatPlainAmount(report.deliveryFeesCents)}</span></div>
            </body>
            </html>
        """.trimIndent()
        printHtml(activity, "EOD_${report.reportDate}", html)
    }

    private fun printHtml(activity: Activity, jobName: String, html: String) {
        val webView = WebView(activity)
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                val pm = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
                val adapter = webView.createPrintDocumentAdapter(jobName)
                pm.print(jobName, adapter, PrintAttributes.Builder().build())
            }
        }
        webView.loadDataWithBaseURL(null, html, "text/HTML", "UTF-8", null)
    }

    private fun esc(s: String?): String = (s ?: "")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
}
