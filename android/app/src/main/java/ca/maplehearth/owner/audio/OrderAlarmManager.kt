package ca.maplehearth.owner.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.AudioTrack
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlin.math.exp
import kotlin.math.sin

class OrderAlarmManager(private val context: Context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    @Volatile
    private var mediaPlayer: MediaPlayer? = null
    @Volatile
    private var bellLoopJob: Job? = null
    @Volatile
    private var testStopJob: Job? = null
    @Volatile
    private var focusRequest: AudioFocusRequest? = null
    @Volatile
    private var isCurrentlyRinging: Boolean = false

    private val alarmAttributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()

    @Synchronized
    fun startRinging(useBuiltInBell: Boolean) {
        testStopJob?.cancel()
        if (isCurrentlyRinging) return
        isCurrentlyRinging = true

        requestFocus()
        ensureAudible()
        startVibration()

        if (!useBuiltInBell && tryStartSystemRingtone()) {
            return
        }
        startBuiltInCounterBellLoop()
    }

    @Synchronized
    fun playTestRing(useBuiltInBell: Boolean) {
        stopRinging()
        startRinging(useBuiltInBell)
        testStopJob = scope.launch {
            delay(2600L)
            stopRinging()
        }
    }

    @Synchronized
    fun stopRinging() {
        testStopJob?.cancel()
        testStopJob = null
        isCurrentlyRinging = false

        bellLoopJob?.cancel()
        bellLoopJob = null

        try {
            mediaPlayer?.let { mp ->
                if (mp.isPlaying) mp.stop()
                mp.reset()
                mp.release()
            }
        } catch (_: Exception) {
        } finally {
            mediaPlayer = null
        }

        stopVibration()
        abandonFocus()
    }

    private fun tryStartSystemRingtone(): Boolean {
        val uris = listOfNotNull(
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        )
        for (uri in uris) {
            try {
                val mp = MediaPlayer().apply {
                    setAudioAttributes(alarmAttributes)
                    setDataSource(context, uri)
                    isLooping = true
                    prepare()
                    start()
                }
                mediaPlayer = mp
                return true
            } catch (_: Exception) {
                // Try next URI or fallback to built-in counter bell
            }
        }
        return false
    }

    private fun startBuiltInCounterBellLoop() {
        bellLoopJob?.cancel()
        val pcmSamples = synthesizeDoubleBellChimePcm()
        bellLoopJob = scope.launch {
            while (isActive && isCurrentlyRinging) {
                playPcmOnce(pcmSamples)
                delay(750L)
            }
        }
    }

    private fun synthesizeDoubleBellChimePcm(): ShortArray {
        val sampleRate = 22050
        val totalMs = 950
        val count = (sampleRate * totalMs) / 1000
        val samples = ShortArray(count)

        for (i in 0 until count) {
            val t = i.toDouble() / sampleRate
            // Two crisp counter-bell strikes at t=0.0s and t=0.28s
            val strike1 = if (t >= 0.0) {
                val env = exp(-t * 9.5)
                (sin(2.0 * Math.PI * 1046.5 * t) * 0.65 +
                    sin(2.0 * Math.PI * 1567.98 * t) * 0.35) * env
            } else 0.0

            val strike2 = if (t >= 0.28) {
                val dt = t - 0.28
                val env = exp(-dt * 8.5)
                (sin(2.0 * Math.PI * 1318.5 * dt) * 0.65 +
                    sin(2.0 * Math.PI * 1975.5 * dt) * 0.35) * env
            } else 0.0

            val mixed = (strike1 + strike2).coerceIn(-0.98, 0.98)
            samples[i] = (mixed * Short.MAX_VALUE * 0.9).toInt().toShort()
        }
        return samples
    }

    private fun playPcmOnce(samples: ShortArray) {
        var track: AudioTrack? = null
        try {
            val bufferBytes = samples.size * 2
            track = AudioTrack.Builder()
                .setAudioAttributes(alarmAttributes)
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(22050)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setBufferSizeInBytes(bufferBytes)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()
            track.write(samples, 0, samples.size)
            track.play()
            Thread.sleep(980L)
        } catch (_: Exception) {
        } finally {
            try {
                track?.stop()
                track?.release()
            } catch (_: Exception) {
            }
        }
    }

    /** An order must be heard even if someone turned the alarm volume down. */
    private fun ensureAudible() {
        try {
            val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM)
            if (audioManager.getStreamVolume(AudioManager.STREAM_ALARM) < max * 6 / 10) {
                audioManager.setStreamVolume(AudioManager.STREAM_ALARM, max * 8 / 10, 0)
            }
        } catch (_: SecurityException) {
            // Do Not Disturb can forbid volume changes; vibration and the full-screen alert still work
        }
    }

    private fun requestFocus() {
        try {
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                .setAudioAttributes(alarmAttributes)
                .setAcceptsDelayedFocusGain(false)
                .build()
            focusRequest = req
            audioManager.requestAudioFocus(req)
        } catch (_: Exception) {
        }
    }

    private fun abandonFocus() {
        try {
            focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
        } catch (_: Exception) {
        } finally {
            focusRequest = null
        }
    }

    @Suppress("DEPRECATION")
    private fun getVibrator(): Vibrator? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            vm?.defaultVibrator
        } else {
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    }

    private fun startVibration() {
        try {
            val vibrator = getVibrator() ?: return
            if (!vibrator.hasVibrator()) return
            val pattern = longArrayOf(0, 450, 250, 450, 800)
            vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0))
        } catch (_: Exception) {
        }
    }

    private fun stopVibration() {
        try {
            getVibrator()?.cancel()
        } catch (_: Exception) {
        }
    }
}
