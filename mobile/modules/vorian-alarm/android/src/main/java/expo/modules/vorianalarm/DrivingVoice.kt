package expo.modules.vorianalarm

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale

/**
 * Driving mode's mouth and ears on the phone: says things out loud with the
 * phone's own voice, plays a chat audio, holds the car's sound while Vorian
 * and the person talk (the music pauses), and, when the car (or a headset) is
 * connected by Bluetooth for calls, uses its speakers and its microphone,
 * like a phone call does. Works with the screen locked, because the driving
 * service keeps Vorian running.
 */
object DrivingVoice {
  /** Set by the module: passes "speech done" and "audio done" back to the app. */
  @Volatile var emit: ((String, Map<String, Any?>) -> Unit)? = null

  private val main = Handler(Looper.getMainLooper())
  private var appContext: Context? = null
  private var tts: TextToSpeech? = null
  private var ttsReady = false
  private val waitingSpeech = mutableListOf<Pair<String, String>>()
  private var player: MediaPlayer? = null
  private var playerId: String? = null
  private var focus: AudioFocusRequest? = null
  private var carMicOn = false
  private var previousMode = AudioManager.MODE_NORMAL

  private fun audio(): AudioManager? = appContext?.getSystemService(AudioManager::class.java)

  fun init(context: Context) {
    main.post {
      appContext = context.applicationContext
      if (tts != null) return@post
      tts = TextToSpeech(context.applicationContext) { status ->
        main.post {
          ttsReady = status == TextToSpeech.SUCCESS
          if (ttsReady) chooseSpanish()
          val queued = waitingSpeech.toList()
          waitingSpeech.clear()
          queued.forEach { (text, id) -> if (ttsReady) speakNow(text, id) else finished(id, false) }
        }
      }.apply {
        setOnUtteranceProgressListener(object : UtteranceProgressListener() {
          override fun onStart(utteranceId: String?) {}
          override fun onDone(utteranceId: String?) { if (utteranceId != null) finished(utteranceId, true) }
          @Deprecated("Deprecated in Java")
          override fun onError(utteranceId: String?) { if (utteranceId != null) finished(utteranceId, false) }
          override fun onError(utteranceId: String?, errorCode: Int) { if (utteranceId != null) finished(utteranceId, false) }
          override fun onStop(utteranceId: String?, interrupted: Boolean) { if (utteranceId != null) finished(utteranceId, false) }
        })
      }
    }
  }

  /** Chilean Spanish when the phone has it, else the closest Spanish voice. */
  private fun chooseSpanish() {
    val engine = tts ?: return
    val wanted = listOf(Locale("es", "CL"), Locale("es", "US"), Locale("es", "419"), Locale("es", "MX"), Locale("es", "ES"), Locale("es"))
    for (locale in wanted) {
      val result = engine.isLanguageAvailable(locale)
      if (result >= TextToSpeech.LANG_AVAILABLE) {
        engine.setLanguage(locale)
        // A voice that needs no internet first, so it never stalls in a tunnel.
        try {
          engine.voices
            ?.filter { it.locale.language == "es" && it.locale.country == engine.voice?.locale?.country && !it.isNetworkConnectionRequired }
            ?.maxByOrNull { it.quality }
            ?.let { engine.setVoice(it) }
        } catch (_: Exception) { /* keep the default voice */ }
        break
      }
    }
    engine.setSpeechRate(1.05f)
  }

  private fun finished(id: String, ok: Boolean) {
    emit?.invoke("onDrivingSpeechDone", mapOf("id" to id, "ok" to ok))
  }

  private fun attributes(): AudioAttributes = AudioAttributes.Builder()
    .setUsage(if (carMicOn) AudioAttributes.USAGE_VOICE_COMMUNICATION else AudioAttributes.USAGE_ASSISTANT)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()

  fun speak(text: String, id: String) {
    main.post {
      if (tts == null || !ttsReady) {
        if (tts == null) { finished(id, false); return@post }
        waitingSpeech.add(text to id)
        return@post
      }
      speakNow(text, id)
    }
  }

  private fun speakNow(text: String, id: String) {
    val engine = tts ?: return finished(id, false)
    engine.setAudioAttributes(attributes())
    val params = Bundle()
    val result = engine.speak(text, TextToSpeech.QUEUE_FLUSH, params, id)
    if (result != TextToSpeech.SUCCESS) finished(id, false)
  }

  fun stopSpeaking() {
    main.post {
      try { tts?.stop() } catch (_: Exception) {}
      stopPlayer(false)
      streamWanted = null
    }
  }

  // --- Vorian's voice played while it still arrives. ---
  // The server sends bare 16-bit mono sound piece by piece; each piece is
  // played as soon as it comes, so Vorian starts talking about 2 s sooner
  // than waiting for the whole phrase. The whole phrase is also kept in a
  // file, so a phrase said again plays at once.
  @Volatile private var streamWanted: String? = null

  fun playStream(url: String, headers: Map<String, String>, body: String, keepAt: String?, id: String) {
    streamWanted = id
    Thread {
      var heard = 0L
      var ok = false
      var voice = ""
      var track: AudioTrack? = null
      var connection: HttpURLConnection? = null
      try {
        connection = (URL(url).openConnection() as HttpURLConnection).apply {
          requestMethod = "POST"
          connectTimeout = 8000
          readTimeout = 10000
          doOutput = true
          headers.forEach { (k, v) -> setRequestProperty(k, v) }
          setRequestProperty("Content-Type", "application/json")
        }
        connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
        if (connection.responseCode == 200 && streamWanted == id) {
          voice = connection.getHeaderField("X-Vorian-Voice") ?: ""
          val rate = connection.getHeaderField("X-Sample-Rate")?.toIntOrNull() ?: 24000
          val minBuffer = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
          val next = AudioTrack.Builder()
            .setAudioAttributes(attributes())
            .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(rate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STREAM)
            .setBufferSizeInBytes(maxOf(minBuffer, rate / 2))
            .build()
          track = next
          val kept = ByteArrayOutputStream()
          val buffer = ByteArray(8192)
          var carry = -1
          var playing = false
          connection.inputStream.use { input ->
            while (streamWanted == id) {
              val read = input.read(buffer)
              if (read < 0) break
              if (read == 0) continue
              // Sound comes in pairs of bytes; a lone last byte waits for its pair.
              var bytes = buffer.copyOf(read)
              if (carry >= 0) { bytes = byteArrayOf(carry.toByte()) + bytes; carry = -1 }
              if (bytes.size % 2 == 1) { carry = bytes.last().toInt() and 0xff; bytes = bytes.copyOf(bytes.size - 1) }
              if (bytes.isEmpty()) continue
              kept.write(bytes)
              if (!playing) { next.play(); playing = true }
              next.write(bytes, 0, bytes.size)
              heard += bytes.size
            }
          }
          if (streamWanted == id && heard > 0) {
            // Let the last pieces finish sounding before saying it is done.
            val frames = heard / 2
            val until = System.currentTimeMillis() + (frames * 1000 / rate) + 1500
            while (streamWanted == id && next.playbackHeadPosition < frames && System.currentTimeMillis() < until) Thread.sleep(20)
            ok = streamWanted == id
            if (ok && keepAt != null) keep(keepAt, kept.toByteArray(), rate)
          }
        }
      } catch (_: Exception) {
        ok = false
      } finally {
        try { track?.stop() } catch (_: Exception) {}
        try { track?.release() } catch (_: Exception) {}
        try { connection?.disconnect() } catch (_: Exception) {}
        if (streamWanted == id) streamWanted = null
        emit?.invoke("onDrivingPlaybackDone", mapOf("id" to id, "ok" to ok, "heard" to (heard > 0), "voice" to voice))
      }
    }.start()
  }

  /** The whole phrase as a WAV file on the phone. */
  private fun keep(path: String, pcm: ByteArray, rate: Int) {
    try {
      val target = File(if (path.startsWith("file://")) android.net.Uri.parse(path).path ?: return else path)
      target.parentFile?.mkdirs()
      val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
      header.put("RIFF".toByteArray()); header.putInt(36 + pcm.size); header.put("WAVE".toByteArray())
      header.put("fmt ".toByteArray()); header.putInt(16); header.putShort(1.toShort()); header.putShort(1.toShort())
      header.putInt(rate); header.putInt(rate * 2); header.putShort(2.toShort()); header.putShort(16.toShort())
      header.put("data".toByteArray()); header.putInt(pcm.size)
      val partial = File(target.path + ".part")
      partial.outputStream().use { it.write(header.array()); it.write(pcm) }
      partial.renameTo(target)
    } catch (_: Exception) { /* played anyway; just not kept */ }
  }

  fun play(url: String, id: String) {
    main.post {
      stopPlayer(false)
      playerId = id
      try {
        val next = MediaPlayer()
        player = next
        next.setAudioAttributes(attributes())
        next.setDataSource(url)
        next.setOnPreparedListener { it.start() }
        next.setOnCompletionListener { stopPlayer(true) }
        next.setOnErrorListener { _, _, _ -> stopPlayer(false); true }
        next.prepareAsync()
      } catch (_: Exception) {
        stopPlayer(false)
      }
    }
  }

  private fun stopPlayer(ok: Boolean) {
    val id = playerId
    playerId = null
    try { player?.release() } catch (_: Exception) {}
    player = null
    if (id != null) emit?.invoke("onDrivingPlaybackDone", mapOf("id" to id, "ok" to ok))
  }

  /** A car or headset that can take calls, connected now. */
  private fun bluetoothCallDevice(manager: AudioManager): AudioDeviceInfo? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null
    return manager.availableCommunicationDevices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO }
  }

  /** What the car is connected with right now: "bluetooth" (calls), "bluetooth_music" or "phone". */
  fun route(): String {
    val manager = audio() ?: return "phone"
    if (bluetoothCallDevice(manager) != null) return "bluetooth"
    val outputs = manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
    return if (outputs.any { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP }) "bluetooth_music" else "phone"
  }

  /**
   * An exchange starts: the music pauses, and with a car for calls its
   * speakers and microphone are used. Calls back with the route in use once
   * the car's audio is ready (the call line takes about a second to open).
   */
  fun beginDialog(useCarMic: Boolean, done: (String) -> Unit) {
    main.post {
      val manager = audio()
      if (manager == null) { done("phone"); return@post }
      if (focus == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
          .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
          .setOnAudioFocusChangeListener { }
          .build()
        if (manager.requestAudioFocus(request) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) focus = request
      }
      val device = if (useCarMic) bluetoothCallDevice(manager) else null
      if (device != null && !carMicOn && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        previousMode = manager.mode
        try {
          manager.mode = AudioManager.MODE_IN_COMMUNICATION
          carMicOn = manager.setCommunicationDevice(device)
        } catch (_: Exception) {
          carMicOn = false
        }
        if (!carMicOn) manager.mode = previousMode
        if (carMicOn) {
          main.postDelayed({ done("bluetooth") }, 1200)
          return@post
        }
      }
      done(if (carMicOn) "bluetooth" else route())
    }
  }

  /** The exchange is over: the car's music comes back. */
  fun endDialog() {
    main.post {
      val manager = audio() ?: return@post
      if (carMicOn && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        try { manager.clearCommunicationDevice() } catch (_: Exception) {}
        try { manager.mode = previousMode } catch (_: Exception) {}
      }
      carMicOn = false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) focus?.let { manager.abandonAudioFocusRequest(it) }
      focus = null
    }
  }

  // --- A clock that keeps running with the screen locked. ---
  // Android pauses the app's own timers while its screen sleeps, even with the
  // driving service on. These run on the phone's main thread instead, which the
  // service keeps awake, and say "time's up" to the app with an event.
  private val timers = HashMap<String, Runnable>()

  fun startTimer(id: String, ms: Long) {
    main.post {
      timers.remove(id)?.let { main.removeCallbacks(it) }
      val run = Runnable { timers.remove(id); emit?.invoke("onDrivingTimer", mapOf("id" to id)) }
      timers[id] = run
      main.postDelayed(run, ms.coerceAtLeast(0L))
    }
  }

  fun clearTimer(id: String) {
    main.post { timers.remove(id)?.let { main.removeCallbacks(it) } }
  }

  private fun clearTimers() {
    main.post { timers.values.forEach { main.removeCallbacks(it) }; timers.clear() }
  }

  fun shutdown() {
    stopSpeaking()
    endDialog()
    clearTimers()
  }
}
