package pt.caetanompro.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** Widget "Diário" do ambiente de trabalho: 4 números e as 3 pendências mais urgentes. */
class DiarioWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(ctx: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { desenhar(ctx, manager, it) }
    }

    override fun onEnabled(ctx: Context) {
        AtualizarWidgetWorker.agendarPeriodico(ctx)
        AtualizarWidgetWorker.atualizarAgora(ctx)
    }

    override fun onAppWidgetOptionsChanged(ctx: Context, manager: AppWidgetManager, id: Int, newOptions: Bundle) {
        desenhar(ctx, manager, id)
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        super.onReceive(ctx, intent)
        if (intent.action == ACAO_ATUALIZAR) {
            AtualizarWidgetWorker.atualizarAgora(ctx)
        }
    }

    companion object {
        private const val ACAO_ATUALIZAR = "pt.caetanompro.app.WIDGET_ATUALIZAR"
        private val HORA = DateTimeFormatter.ofPattern("HH:mm")
        private val ITENS = listOf(
            intArrayOf(R.id.item0, R.id.item0_ponto, R.id.item0_titulo, R.id.item0_detalhe, R.id.item0_chip),
            intArrayOf(R.id.item1, R.id.item1_ponto, R.id.item1_titulo, R.id.item1_detalhe, R.id.item1_chip),
            intArrayOf(R.id.item2, R.id.item2_ponto, R.id.item2_titulo, R.id.item2_detalhe, R.id.item2_chip),
        )

        private fun ids(ctx: Context): IntArray =
            AppWidgetManager.getInstance(ctx).getAppWidgetIds(ComponentName(ctx, DiarioWidgetProvider::class.java))

        fun temWidgets(ctx: Context) = ids(ctx).isNotEmpty()

        fun redesenharTodos(ctx: Context) {
            val manager = AppWidgetManager.getInstance(ctx)
            ids(ctx).forEach { desenhar(ctx, manager, it) }
        }

        private fun desenhar(ctx: Context, manager: AppWidgetManager, id: Int) {
            val v = RemoteViews(ctx.packageName, R.layout.widget_diario)
            val dados = WidgetStore.ler(ctx)

            // Tocar no widget abre o Diário na app; o ícone de seta atualiza.
            val abrir = Intent(ctx, MainActivity::class.java)
                .putExtra(MainActivity.EXTRA_ROTA, "#/painel")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            v.setOnClickPendingIntent(R.id.raiz, PendingIntent.getActivity(ctx, 0, abrir, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            val atualizar = Intent(ctx, DiarioWidgetProvider::class.java).setAction(ACAO_ATUALIZAR)
            v.setOnClickPendingIntent(R.id.atualizar, PendingIntent.getBroadcast(ctx, 1, atualizar, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))

            when (dados?.optString("estado")) {
                "ok" -> desenharResumo(ctx, v, dados, compacto(manager, id))
                "sem-acesso" -> desenharMensagem(ctx, v, ctx.getString(R.string.sem_acesso))
                "sem-sessao" -> desenharMensagem(ctx, v, ctx.getString(R.string.sem_sessao))
                else -> desenharMensagem(ctx, v, ctx.getString(R.string.a_carregar))
            }
            manager.updateAppWidget(id, v)
        }

        /** Widget baixo (2 linhas de ícones ou menos): só os números. */
        private fun compacto(manager: AppWidgetManager, id: Int): Boolean =
            manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 200) < 160

        private fun desenharMensagem(ctx: Context, v: RemoteViews, texto: String) {
            v.setTextViewText(R.id.titulo, ctx.getString(R.string.widget_nome))
            v.setViewVisibility(R.id.numeros, View.GONE)
            v.setViewVisibility(R.id.lista, View.GONE)
            v.setViewVisibility(R.id.estado, View.VISIBLE)
            v.setTextViewText(R.id.estado, texto)
            v.setTextViewText(R.id.rodape, "")
        }

        private fun desenharResumo(ctx: Context, v: RemoteViews, d: JSONObject, compacto: Boolean) {
            val nome = d.optString("nome").takeIf { it.isNotBlank() && it != "null" }
            v.setTextViewText(R.id.titulo, listOfNotNull(d.optString("saudacao", "Diário"), nome).joinToString(", "))
            v.setViewVisibility(R.id.numeros, View.VISIBLE)
            v.setTextViewText(R.id.urgentes, d.optInt("urgentes").toString())
            v.setTextViewText(R.id.pendentes, d.optInt("pendentes").toString())
            v.setTextViewText(R.id.mensagens, d.optInt("mensagens").toString())
            v.setTextViewText(R.id.entregas, d.optInt("entregasHoje").toString())

            val itens = d.optJSONArray("itens")
            val n = itens?.length() ?: 0
            v.setViewVisibility(R.id.lista, if (compacto || n == 0) View.GONE else View.VISIBLE)
            v.setViewVisibility(R.id.estado, if (!compacto && n == 0) View.VISIBLE else View.GONE)
            if (n == 0) v.setTextViewText(R.id.estado, ctx.getString(R.string.sem_pendentes))
            ITENS.forEachIndexed { i, ids ->
                val it = itens?.optJSONObject(i)
                v.setViewVisibility(ids[0], if (it == null) View.GONE else View.VISIBLE)
                if (it != null) {
                    val resp = it.optString("resp").takeIf { r -> r.isNotBlank() && r != "null" }
                    val cor = when (it.optString("severidade")) { "alta" -> R.color.urgente; else -> R.color.media }
                    v.setTextColor(ids[1], ctx.getColor(cor))
                    v.setTextViewText(ids[2], it.optString("titulo"))
                    v.setTextViewText(ids[3], listOfNotNull(resp, it.optString("detalhe")).joinToString(" · "))
                    v.setTextViewText(ids[4], it.optString("chip").takeIf { c -> c != "null" } ?: "")
                }
            }

            val hora = runCatching { HORA.format(Instant.parse(d.optString("atualizadoEm")).atZone(ZoneId.systemDefault())) }.getOrNull()
            v.setTextViewText(R.id.rodape, listOfNotNull(d.optString("vista").takeIf { it.isNotBlank() }, hora?.let { "Atualizado às $it" }).joinToString(" · "))
        }
    }
}
