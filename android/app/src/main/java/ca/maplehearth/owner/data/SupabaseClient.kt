package ca.maplehearth.owner.data

import ca.maplehearth.owner.BuildConfig
import ca.maplehearth.owner.model.AddonGroupRow
import ca.maplehearth.owner.model.AddonOptionRow
import ca.maplehearth.owner.model.AuthSession
import ca.maplehearth.owner.model.EndOfDayReport
import ca.maplehearth.owner.model.MenuItemRow
import ca.maplehearth.owner.model.RestaurantOrder
import ca.maplehearth.owner.model.RestaurantSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

class SupabaseApiException(val statusCode: Int, message: String) : IOException(message)

object SupabaseClient {
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .pingInterval(25, TimeUnit.SECONDS)
        .build()

    private val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
    private val anonKey = BuildConfig.SUPABASE_ANON_KEY

    suspend fun signInWithPassword(email: String, password: String): AuthSession =
        withContext(Dispatchers.IO) {
            val bodyJson = buildJsonObject {
                put("email", email.trim())
                put("password", password)
            }.toString()

            val req = Request.Builder()
                .url("$baseUrl/auth/v1/token?grant_type=password")
                .addHeader("apikey", anonKey)
                .addHeader("Content-Type", "application/json")
                .post(bodyJson.toRequestBody(jsonMediaType))
                .build()

            executeJson(req) { raw -> json.decodeFromString<AuthSession>(raw) }
        }

    suspend fun refreshSession(refreshToken: String): AuthSession =
        withContext(Dispatchers.IO) {
            val bodyJson = buildJsonObject {
                put("refresh_token", refreshToken)
            }.toString()

            val req = Request.Builder()
                .url("$baseUrl/auth/v1/token?grant_type=refresh_token")
                .addHeader("apikey", anonKey)
                .addHeader("Content-Type", "application/json")
                .post(bodyJson.toRequestBody(jsonMediaType))
                .build()

            executeJson(req) { raw -> json.decodeFromString<AuthSession>(raw) }
        }

    suspend fun fetchRestaurantSettings(accessToken: String? = null): RestaurantSettings =
        withContext(Dispatchers.IO) {
            val bearer = accessToken ?: anonKey
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/restaurant_settings?id=eq.1&select=*")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $bearer")
                .get()
                .build()

            val list = executeJson(req) { raw -> json.decodeFromString<List<RestaurantSettings>>(raw) }
            list.firstOrNull() ?: RestaurantSettings()
        }

    suspend fun updateAcceptingOrders(
        accessToken: String,
        accepting: Boolean
    ): RestaurantSettings = withContext(Dispatchers.IO) {
        val bodyJson = buildJsonObject {
            put("is_accepting_orders", accepting)
        }.toString()

        val req = Request.Builder()
            .url("$baseUrl/rest/v1/restaurant_settings?id=eq.1")
            .addHeader("apikey", anonKey)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("Content-Type", "application/json")
            .addHeader("Prefer", "return=representation")
            .patch(bodyJson.toRequestBody(jsonMediaType))
            .build()

        val list = executeJson(req) { raw -> json.decodeFromString<List<RestaurantSettings>>(raw) }
        list.firstOrNull() ?: throw SupabaseApiException(500, "Failed to update store status")
    }

    suspend fun fetchOrders(accessToken: String): List<RestaurantOrder> =
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/orders?select=*&order=created_at.desc&limit=100")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .get()
                .build()

            executeJson(req) { raw -> json.decodeFromString<List<RestaurantOrder>>(raw) }
        }

    /** Only orders changed since [updatedAt]; keeps an always-on device inside the free data allowance. */
    suspend fun fetchOrdersSince(accessToken: String, updatedAt: String): List<RestaurantOrder> =
        withContext(Dispatchers.IO) {
            val since = java.net.URLEncoder.encode(updatedAt, "UTF-8")
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/orders?select=*&updated_at=gte.$since&order=updated_at.asc&limit=200")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .get()
                .build()

            executeJson(req) { raw -> json.decodeFromString<List<RestaurantOrder>>(raw) }
        }

    suspend fun updateOrderStatus(
        accessToken: String,
        orderId: String,
        newStatus: String? = null,
        estimatedMinutes: Int? = null,
        paymentStatus: String? = null,
        cancelReason: String? = null,
        isPrinted: Boolean? = null
    ): RestaurantOrder = withContext(Dispatchers.IO) {
        val bodyJson = buildJsonObject {
            if (newStatus != null) put("status", newStatus)
            if (estimatedMinutes != null) put("estimated_minutes", estimatedMinutes)
            if (paymentStatus != null) put("payment_status", paymentStatus)
            if (!cancelReason.isNullOrBlank()) put("cancel_reason", cancelReason.trim())
            if (isPrinted != null) put("is_printed", isPrinted)
        }.toString()

        val req = Request.Builder()
            .url("$baseUrl/rest/v1/orders?id=eq.$orderId")
            .addHeader("apikey", anonKey)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("Content-Type", "application/json")
            .addHeader("Prefer", "return=representation")
            .patch(bodyJson.toRequestBody(jsonMediaType))
            .build()

        val updated = executeJson(req) { raw -> json.decodeFromString<List<RestaurantOrder>>(raw) }
        updated.firstOrNull() ?: throw SupabaseApiException(404, "Order update returned no row")
    }

    suspend fun fetchEndOfDayReport(accessToken: String, dateIso: String? = null): EndOfDayReport =
        withContext(Dispatchers.IO) {
            val bodyJson = buildJsonObject {
                if (!dateIso.isNullOrBlank()) put("p_date", dateIso)
            }.toString()

            val req = Request.Builder()
                .url("$baseUrl/rest/v1/rpc/get_end_of_day_report")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .addHeader("Content-Type", "application/json")
                .post(bodyJson.toRequestBody(jsonMediaType))
                .build()

            executeJson(req) { raw -> json.decodeFromString<EndOfDayReport>(raw) }
        }

    suspend fun fetchMenuItems(accessToken: String): List<MenuItemRow> =
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/menu_items?select=*&order=sort_order.asc")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .get()
                .build()
            executeJson(req) { raw -> json.decodeFromString<List<MenuItemRow>>(raw) }
        }

    suspend fun setMenuItemAvailable(accessToken: String, id: String, available: Boolean) {
        withContext(Dispatchers.IO) {
            val bodyJson = buildJsonObject { put("is_available", available) }.toString()
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/menu_items?id=eq.$id")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .addHeader("Content-Type", "application/json")
                .patch(bodyJson.toRequestBody(jsonMediaType))
                .build()
            executeJson(req) { Unit }
        }
    }

    suspend fun createMenuItem(
        accessToken: String,
        category: String,
        name: String,
        description: String,
        priceCents: Int,
        addonGroupIds: List<String>,
        sortOrder: Int
    ) {
        withContext(Dispatchers.IO) {
            val bodyJson = buildJsonObject {
                put("category", category.trim())
                put("name", name.trim())
                put("description", description.trim())
                put("price_cents", priceCents)
                put("is_available", true)
                put("sort_order", sortOrder)
                put("addon_group_ids", buildJsonArray { addonGroupIds.forEach { add(kotlinx.serialization.json.JsonPrimitive(it)) } })
            }.toString()
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/menu_items")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .addHeader("Content-Type", "application/json")
                .post(bodyJson.toRequestBody(jsonMediaType))
                .build()
            executeJson(req) { Unit }
        }
    }

    suspend fun updateMenuItem(
        accessToken: String,
        id: String,
        category: String,
        name: String,
        description: String,
        priceCents: Int,
        addonGroupIds: List<String>
    ) {
        withContext(Dispatchers.IO) {
            val bodyJson = buildJsonObject {
                put("category", category.trim())
                put("name", name.trim())
                put("description", description.trim())
                put("price_cents", priceCents)
                put("addon_group_ids", buildJsonArray { addonGroupIds.forEach { add(kotlinx.serialization.json.JsonPrimitive(it)) } })
            }.toString()
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/menu_items?id=eq.$id")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .addHeader("Content-Type", "application/json")
                .patch(bodyJson.toRequestBody(jsonMediaType))
                .build()
            executeJson(req) { Unit }
        }
    }

    suspend fun deleteMenuItem(accessToken: String, id: String) {
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/menu_items?id=eq.$id")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .delete()
                .build()
            executeJson(req) { Unit }
        }
    }

    suspend fun fetchAddonGroups(accessToken: String): List<AddonGroupRow> =
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/addon_groups?select=*&order=sort_order.asc")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .get()
                .build()
            executeJson(req) { raw -> json.decodeFromString<List<AddonGroupRow>>(raw) }
        }

    suspend fun fetchAddonOptions(accessToken: String): List<AddonOptionRow> =
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/addon_options?select=*&order=sort_order.asc")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .get()
                .build()
            executeJson(req) { raw -> json.decodeFromString<List<AddonOptionRow>>(raw) }
        }

    suspend fun setAddonGroupAvailable(accessToken: String, id: String, available: Boolean) {
        withContext(Dispatchers.IO) {
            val bodyJson = buildJsonObject { put("is_available", available) }.toString()
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/addon_groups?id=eq.$id")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .addHeader("Content-Type", "application/json")
                .patch(bodyJson.toRequestBody(jsonMediaType))
                .build()
            executeJson(req) { Unit }
        }
    }

    suspend fun setAddonOptionAvailable(accessToken: String, id: String, available: Boolean) {
        withContext(Dispatchers.IO) {
            val bodyJson = buildJsonObject { put("is_available", available) }.toString()
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/addon_options?id=eq.$id")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .addHeader("Content-Type", "application/json")
                .patch(bodyJson.toRequestBody(jsonMediaType))
                .build()
            executeJson(req) { Unit }
        }
    }

    suspend fun createAddonGroup(accessToken: String, name: String, selectionType: String, sortOrder: Int) {
        withContext(Dispatchers.IO) {
            val bodyJson = buildJsonObject {
                put("name", name.trim())
                put("selection_type", selectionType)
                put("is_available", true)
                put("sort_order", sortOrder)
            }.toString()
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/addon_groups")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .addHeader("Content-Type", "application/json")
                .post(bodyJson.toRequestBody(jsonMediaType))
                .build()
            executeJson(req) { Unit }
        }
    }

    suspend fun deleteAddonGroup(accessToken: String, id: String) {
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/addon_groups?id=eq.$id")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .delete()
                .build()
            executeJson(req) { Unit }
        }
    }

    suspend fun createAddonOption(accessToken: String, groupId: String, name: String, priceCents: Int, sortOrder: Int) {
        withContext(Dispatchers.IO) {
            val bodyJson = buildJsonObject {
                put("group_id", groupId)
                put("name", name.trim())
                put("price_cents", priceCents)
                put("is_available", true)
                put("sort_order", sortOrder)
            }.toString()
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/addon_options")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .addHeader("Content-Type", "application/json")
                .post(bodyJson.toRequestBody(jsonMediaType))
                .build()
            executeJson(req) { Unit }
        }
    }

    suspend fun deleteAddonOption(accessToken: String, id: String) {
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/addon_options?id=eq.$id")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .delete()
                .build()
            executeJson(req) { Unit }
        }
    }

    private inline fun <T> executeJson(request: Request, parse: (String) -> T): T {
        http.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw SupabaseApiException(response.code, extractErrorMessage(raw, response.code))
            }
            return parse(raw)
        }
    }

    private fun extractErrorMessage(raw: String, code: Int): String {
        if (raw.isBlank()) return "HTTP $code"
        return try {
            val obj: JsonObject = json.parseToJsonElement(raw).jsonObject
            obj["error_description"]?.jsonPrimitive?.content
                ?: obj["message"]?.jsonPrimitive?.content
                ?: obj["msg"]?.jsonPrimitive?.content
                ?: obj["error"]?.jsonPrimitive?.content
                ?: "HTTP $code"
        } catch (_: Exception) {
            "HTTP $code"
        }
    }
}
