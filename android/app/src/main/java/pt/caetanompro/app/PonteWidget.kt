package pt.caetanompro.app

import android.content.Context
import android.webkit.JavascriptInterface

/** `window.CaetanoWidget` dentro da WebView: a página /widget/dados entrega aqui o resumo. */
class PonteWidget(private val ctx: Context, private val aoPublicar: (String) -> Unit = {}) {
    @JavascriptInterface
    fun publicar(json: String) {
        WidgetStore.guardar(ctx, json)
        DiarioWidgetProvider.redesenharTodos(ctx)
        aoPublicar(json)
    }

    companion object { const val NOME = "CaetanoWidget" }
}
