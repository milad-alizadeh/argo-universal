package expo.modules.argovoiceglow

import android.content.Context
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import expo.modules.argoconversationlevels.ArgoConversationLevelsModule
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ComposableScope
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.ExpoComposeView
import io.github.dwite.voiceglow.VoiceGlow
import io.github.dwite.voiceglow.VoiceGlowTheme
import io.github.dwite.voiceglow.VoiceGlowType

class ArgoVoiceGlowModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ArgoVoiceGlow")

    View(ArgoVoiceGlowView::class) {
      Prop("active") { view: ArgoVoiceGlowView, active: Boolean -> view.updateActive(active) }
      Prop("dark") { view: ArgoVoiceGlowView, dark: Boolean -> view.updateDark(dark) }
    }
  }
}

class ArgoVoiceGlowView(context: Context, appContext: AppContext) :
  ExpoComposeView<ComposeProps>(context, appContext, withHostingView = true) {
  private var active by mutableStateOf(false)
  private var dark by mutableStateOf(false)
  private val levels = checkNotNull(appContext.registry.getModule<ArgoConversationLevelsModule>()) {
    "ArgoVoiceGlow requires ArgoConversationLevels."
  }

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
  }

  @Composable
  override fun ComposableScope.Content() {
    VoiceGlow(
      level = {
        if (active) {
          val reading = levels.readLevels()
          maxOf(reading.input, reading.output).toFloat()
        } else {
          0f
        }
      },
      modifier = Modifier
        .fillMaxSize()
        // Match the web's 96 px fade, keeping the mask inside this decorative layer.
        .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
        .drawWithCache {
          val mask = Brush.verticalGradient(
            listOf(Color.Transparent, Color.Black),
            endY = 96.dp.toPx(),
          )
          onDrawWithContent {
            drawContent()
            drawRect(mask, blendMode = BlendMode.DstIn)
          }
        },
      type = VoiceGlowType.Mobile,
      theme = if (dark) VoiceGlowTheme.Dark else VoiceGlowTheme.Light,
      active = active,
    )
  }

  fun updateActive(value: Boolean) {
    active = value
  }

  fun updateDark(value: Boolean) {
    dark = value
  }
}
