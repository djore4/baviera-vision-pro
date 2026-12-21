package pt.caetanompro.app

import android.content.Context
import org.json.JSONObject

/** O último resumo do Diário recebido da plataforma (JSON de src/lib/widget-diario.ts). */
object WidgetStore {
    private const val PREFS = "widget_diario"
    private const val CHAVE = "json"

    fun guardar(ctx: Context, json: String) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(CHAVE, json).apply()
    }

    /** Sem sessão na app: o widget pede para iniciar sessão (e apaga os números de quem saiu). */
    fun marcarSemSessao(ctx: Context) = guardar(ctx, JSONObject().put("v", 1).put("estado", "sem-sessao").toString())

    fun ler(ctx: Context): JSONObject? =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(CHAVE, null)
            ?.let { runCatching { JSONObject(it) }.getOrNull() }
}
