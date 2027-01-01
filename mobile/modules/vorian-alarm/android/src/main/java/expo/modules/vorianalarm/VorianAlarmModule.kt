package expo.modules.vorianalarm

import android.app.NotificationManager
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class VorianAlarmModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext) { "No context" }

  override fun definition() = ModuleDefinition {
    Name("VorianAlarm")

    Events("onDrivingSpeechDone", "onDrivingPlaybackDone", "onDrivingStopped", "onDrivingTimer")

    OnCreate {
      DrivingVoice.emit = { name, body -> this@VorianAlarmModule.sendEvent(name, body) }
    }

    OnDestroy {
      DrivingVoice.emit = null
    }

    // --- Driving mode: Vorian talks and listens with the screen locked. ---

    /** Starts the driving service (its notification) and the phone's voice. */
    Function("startDriving") {
      DrivingVoice.init(context)
      DrivingService.start(context)
    }

    Function("stopDriving") {
      DrivingVoice.shutdown()
      DrivingService.stop(context)
    }

    Function("isDriving") { DrivingService.running }

    Function("drivingSpeak") { text: String, id: String -> DrivingVoice.speak(text, id) }

    Function("drivingStopSpeaking") { DrivingVoice.stopSpeaking() }

    Function("drivingPlay") { url: String, id: String -> DrivingVoice.play(url, id) }

    /** Vorian's voice played while it arrives (app 1.0.7 and later); ends with onDrivingPlaybackDone { id, ok, heard, voice }. */
    Function("drivingPlayStream") { url: String, headers: Map<String, String>, body: String, keepAt: String?, id: String ->
      DrivingVoice.playStream(url, headers, body, keepAt, id)
    }

    Function("drivingRoute") { DrivingVoice.route() }

    AsyncFunction("drivingBeginDialog") { useCarMic: Boolean, promise: Promise ->
      DrivingVoice.beginDialog(useCarMic) { route -> promise.resolve(route) }
    }

    Function("drivingEndDialog") { DrivingVoice.endDialog() }

    /** A timer that also runs with the screen locked; ends with onDrivingTimer { id }. */
    Function("drivingStartTimer") { id: String, ms: Double -> DrivingVoice.startTimer(id, ms.toLong()) }

    Function("drivingClearTimer") { id: String -> DrivingVoice.clearTimer(id) }

    /** Saves the summary time and days and sets the next alarm. Returns its time in ms, or null. */
    Function("configureBriefing") { enabled: Boolean, hour: Int, minute: Int, days: List<Int>, title: String, body: String ->
      BriefingScheduler.save(context, enabled, hour, minute, days, title, body)
      BriefingScheduler.scheduleNext(context)?.toDouble()
    }

    /** Vorian is in view and about to say the summary: the alarm stops ringing. */
    Function("dismissBriefing") { BriefingScheduler.dismiss(context) }

    /** How many times it has insisted today, and whether it will again if nobody answers. */
    Function("briefingRound") { BriefingScheduler.round(context) }

    /** Nobody answered: ten minutes from now. False when it already insisted enough. */
    Function("insistBriefing") { BriefingScheduler.insistLater(context) }

    Function("briefingAttended") { BriefingScheduler.attended(context) }

    /** The summary is over: Vorian no longer shows over the lock screen. */
    Function("releaseLockScreen") {
      BriefingScheduler.dismiss(context)
      VorianActivity.current?.get()?.let { VorianActivity.showOverLockScreen(it, false) }
    }

    /** Android 14+ asks the person to allow full-screen alarms for each app. */
    Function("canUseFullScreen") {
      if (Build.VERSION.SDK_INT >= 34) {
        context.getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() ?: false
      } else {
        true
      }
    }

    Function("openFullScreenSettings") {
      if (Build.VERSION.SDK_INT >= 34) {
        val intent = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}"))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
      }
    }

    /** "Hablar con Vorian" when pressing and holding the app icon. */
    Function("setVoiceShortcut") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1) {
        val manager = context.getSystemService(ShortcutManager::class.java) ?: return@Function false
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse("ping://voz")).setPackage(context.packageName)
        val shortcut = ShortcutInfo.Builder(context, "vorian_voice")
          .setShortLabel("Hablar con Vorian")
          .setLongLabel("Hablar con Vorian")
          .setIcon(Icon.createWithResource(context, android.R.drawable.ic_btn_speak_now))
          .setIntent(intent)
          .build()
        val driving = ShortcutInfo.Builder(context, "vorian_driving")
          .setShortLabel("Modo conducir")
          .setLongLabel("Modo conducir")
          .setIcon(Icon.createWithResource(context, android.R.drawable.ic_menu_directions))
          .setIntent(Intent(Intent.ACTION_VIEW, Uri.parse("ping://conducir")).setPackage(context.packageName))
          .build()
        manager.dynamicShortcuts = listOf(shortcut, driving)
        true
      } else {
        false
      }
    }
  }
}
