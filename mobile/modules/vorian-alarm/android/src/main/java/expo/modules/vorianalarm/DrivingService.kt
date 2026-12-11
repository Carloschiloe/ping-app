package expo.modules.vorianalarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * Driving mode, kept alive with the screen locked: Android lets Vorian keep
 * listening and talking only while this service shows its notification.
 * The notification also ends the mode with one tap.
 */
class DrivingService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      DrivingVoice.emit?.invoke("onDrivingStopped", mapOf("by" to "notification"))
      DrivingVoice.shutdown()
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return START_NOT_STICKY
    }
    ensureChannel(this)
    val notification = notification(this)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (_: Exception) {
      // Android refused (no microphone permission, or Vorian was not on screen).
      DrivingVoice.emit?.invoke("onDrivingStopped", mapOf("by" to "system"))
      stopSelf()
      return START_NOT_STICKY
    }
    if (wakeLock == null) {
      wakeLock = getSystemService(PowerManager::class.java)
        ?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "vorian:driving")
        ?.apply { acquire(MAX_DRIVE_MS) }
    }
    running = true
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    running = false
    try { wakeLock?.takeIf { it.isHeld }?.release() } catch (_: Exception) {}
    wakeLock = null
    super.onDestroy()
  }

  companion object {
    const val CHANNEL_ID = "vorian_driving"
    const val NOTIFICATION_ID = 7310
    const val ACTION_STOP = "app.vorian.driving.STOP"
    private const val MAX_DRIVE_MS = 4 * 60 * 60 * 1000L
    @Volatile var running = false

    fun start(context: Context): Boolean = try {
      ContextCompat.startForegroundService(context, Intent(context, DrivingService::class.java))
      true
    } catch (_: Exception) {
      false
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, DrivingService::class.java))
      running = false
    }

    private fun ensureChannel(context: Context) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val manager = context.getSystemService(NotificationManager::class.java) ?: return
      if (manager.getNotificationChannel(CHANNEL_ID) != null) return
      val channel = NotificationChannel(CHANNEL_ID, "Modo conducir", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Aviso mientras Vorian te acompaña manejando"
        setShowBadge(false)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      }
      manager.createNotificationChannel(channel)
    }

    private fun notification(context: Context): Notification {
      val open = PendingIntent.getActivity(
        context, 7311,
        Intent(Intent.ACTION_VIEW, Uri.parse("ping://conducir")).setPackage(context.packageName)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      val stop = PendingIntent.getService(
        context, 7312,
        Intent(context, DrivingService::class.java).setAction(ACTION_STOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      return NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_btn_speak_now)
        .setContentTitle("Modo conducir")
        .setContentText("Vorian te avisa por voz cuando te escriban.")
        .setOngoing(true)
        .setCategory(NotificationCompat.CATEGORY_SERVICE)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setContentIntent(open)
        .addAction(0, "Terminar", stop)
        .build()
    }
  }
}
