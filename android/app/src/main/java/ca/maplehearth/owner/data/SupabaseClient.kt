package ca.maplehearth.owner.data

import ca.maplehearth.owner.BuildConfig
import ca.maplehearth.owner.model.AuthSession
import ca.maplehearth.owner.model.RestaurantOrder
import ca.maplehearth.owner.model.RestaurantSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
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
                .url("$baseUrl/rest/v1/orders?select=*&order=created_at.desc&limit=80")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $accessToken")
                .get()
                .build()

            executeJson(req) { raw -> json.decodeFromString<List<RestaurantOrder>>(raw) }
        }

    suspend fun updateOrderStatus(
        accessToken: String,
        orderId: String,
        newStatus: String,
        estimatedMinutes: Int? = null,
        paymentStatus: String? = null,
        cancelReason: String? = null
    ): RestaurantOrder = withContext(Dispatchers.IO) {
        val bodyJson = buildJsonObject {
            put("status", newStatus)
            if (estimatedMinutes != null) put("estimated_minutes", estimatedMinutes)
            if (paymentStatus != null) put("payment_status", paymentStatus)
            if (!cancelReason.isNullOrBlank()) put("cancel_reason", cancelReason.trim())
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
