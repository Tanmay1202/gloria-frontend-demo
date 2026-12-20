package ca.maplehearth.owner.data

import ca.maplehearth.owner.BuildConfig
import ca.maplehearth.owner.model.ConnectionState
import ca.maplehearth.owner.model.RealtimeEnvelope
import ca.maplehearth.owner.model.RestaurantOrder
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.concurrent.atomic.AtomicInteger

class SupabaseRealtimeSocket(
    private val scope: CoroutineScope,
    private val onConnectionState: (ConnectionState) -> Unit,
    private val onSubscribed: () -> Unit,
    private val onOrderEvent: (eventType: String, order: RestaurantOrder) -> Unit,
    private val onDisconnected: () -> Unit
) {
    private val refCounter = AtomicInteger(1)
    private var webSocket: WebSocket? = null
    private var heartbeatJob: Job? = null
    @Volatile
    private var currentAccessToken: String? = null
    @Volatile
    private var isStopped = false

    private val channelTopic = "realtime:public:orders"

    fun connect(accessToken: String) {
        isStopped = false
        currentAccessToken = accessToken
        closeSocketOnly()

        val wsUrl = BuildConfig.SUPABASE_URL
            .trimEnd('/')
            .replace("https://", "wss://")
            .replace("http://", "ws://") +
            "/realtime/v1/websocket?apikey=${BuildConfig.SUPABASE_ANON_KEY}&vsn=1.0.0"

        onConnectionState(ConnectionState.CONNECTING)

        val request = Request.Builder().url(wsUrl).build()
        webSocket = SupabaseClient.http.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                sendJoin(webSocket, currentAccessToken ?: return)
                startHeartbeat(webSocket)
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                handleMessage(text)
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                heartbeatJob?.cancel()
                if (!isStopped) {
                    onConnectionState(ConnectionState.SYNCING_POLL)
                    onDisconnected()
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                heartbeatJob?.cancel()
                if (!isStopped) {
                    onConnectionState(ConnectionState.SYNCING_POLL)
                    onDisconnected()
                }
            }
        })
    }

    fun updateAccessToken(newAccessToken: String) {
        currentAccessToken = newAccessToken
        val ws = webSocket ?: return
        val payload = buildJsonObject {
            put("topic", channelTopic)
            put("event", "access_token")
            put("payload", buildJsonObject { put("access_token", newAccessToken) })
            put("ref", refCounter.getAndIncrement().toString())
        }.toString()
        ws.send(payload)
    }

    fun disconnect() {
        isStopped = true
        closeSocketOnly()
    }

    private fun closeSocketOnly() {
        heartbeatJob?.cancel()
        heartbeatJob = null
        try {
            webSocket?.close(1000, "Closing")
        } catch (_: Exception) {
        }
        webSocket = null
    }

    private fun sendJoin(ws: WebSocket, token: String) {
        val joinMsg = buildJsonObject {
            put("topic", channelTopic)
            put("event", "phx_join")
            put(
                "payload",
                buildJsonObject {
                    put(
                        "config",
                        buildJsonObject {
                            put("broadcast", buildJsonObject { put("self", false) })
                            put("presence", buildJsonObject { put("key", "") })
                            put(
                                "postgres_changes",
                                buildJsonArray {
                                    add(
                                        buildJsonObject {
                                            put("event", "*")
                                            put("schema", "public")
                                            put("table", "orders")
                                        }
                                    )
                                }
                            )
                        }
                    )
                    put("access_token", token)
                }
            )
            put("ref", refCounter.getAndIncrement().toString())
        }.toString()
        ws.send(joinMsg)
    }

    private fun startHeartbeat(ws: WebSocket) {
        heartbeatJob?.cancel()
        heartbeatJob = scope.launch(Dispatchers.IO) {
            while (isActive && !isStopped) {
                delay(25_000L)
                val hb = buildJsonObject {
                    put("topic", "phoenix")
                    put("event", "heartbeat")
                    put("payload", buildJsonObject {})
                    put("ref", refCounter.getAndIncrement().toString())
                }.toString()
                if (!ws.send(hb)) break
            }
        }
    }

    private fun handleMessage(raw: String) {
        try {
            val trimmed = raw.trim()
            if (trimmed.startsWith("[")) {
                // In case Phoenix sends v2 array framing unexpectedly
                val arr = SupabaseClient.json.parseToJsonElement(trimmed) as? JsonArray ?: return
                if (arr.size >= 5) {
                    val topic = arr[2].jsonPrimitive.content
                    val event = arr[3].jsonPrimitive.content
                    val payload = arr[4]
                    processEnvelope(topic, event, payload)
                }
                return
            }

            val env = SupabaseClient.json.decodeFromString<RealtimeEnvelope>(trimmed)
            processEnvelope(env.topic, env.event, env.payload)
        } catch (_: Exception) {
            // Ignore malformed non-data frames safely
        }
    }

    private fun processEnvelope(
        topic: String?,
        event: String?,
        payload: kotlinx.serialization.json.JsonElement?
    ) {
        if (event == "phx_reply" && topic == channelTopic) {
            val status = payload?.jsonObject?.get("status")?.jsonPrimitive?.content
            if (status == "ok") {
                onConnectionState(ConnectionState.CONNECTING)
            } else {
                onConnectionState(ConnectionState.SYNCING_POLL)
            }
            return
        }

        if (event == "system" && topic == channelTopic) {
            val status = payload?.jsonObject?.get("status")?.jsonPrimitive?.content
            if (status == "ok") {
                onConnectionState(ConnectionState.LIVE)
                onSubscribed()
            }
            return
        }

        if (event == "postgres_changes") {
            val dataObj = payload?.jsonObject?.get("data")?.jsonObject ?: return
            val changeType = dataObj["type"]?.jsonPrimitive?.content ?: return
            val recordEl = dataObj["record"] ?: return
            if (changeType == "INSERT" || changeType == "UPDATE") {
                val order = SupabaseClient.json.decodeFromJsonElement<RestaurantOrder>(recordEl)
                onOrderEvent(changeType, order)
            }
        }
    }
}
