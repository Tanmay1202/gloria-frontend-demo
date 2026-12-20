package ca.maplehearth.owner.audio

import android.app.Activity
import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import ca.maplehearth.owner.model.CanadianFormat
import ca.maplehearth.owner.model.EndOfDayReport
import ca.maplehearth.owner.model.RestaurantOrder
import ca.maplehearth.owner.model.RestaurantSettings

object ReceiptPrinter {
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
              ${if (!order.specialInstructions.isNullOrBlank()) "<div style='margin-top:4px'><b>Note:</b> ${esc(order.specialInstructions)}</div>" else ""}
              <div class="hr"></div>
              $itemsHtml
              <div class="hr"></div>
              <div class="row"><span>Sub-Total:</span><span>${esc(CanadianFormat.formatCad(order.subtotalCents))}</span></div>
              <div class="row"><span>${esc(order.taxLabel)}:</span><span>${esc(CanadianFormat.formatCad(order.taxCents))}</span></div>
              <div class="row total"><span>Total (CAD):</span><span>${esc(CanadianFormat.formatCad(order.totalCents))}</span></div>
            </body>
            </html>
        """.trimIndent()

        printHtml(activity, "Order_${order.orderCode}", html)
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
