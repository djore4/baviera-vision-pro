package pt.caetanompro.app

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.util.concurrent.TimeUnit

/**
 * Atualiza o widget: abre a plataforma numa WebView invisível, com a sessão do utilizador
 * (a mesma da app), na rota /widget/dados. A página corre o código do tab Diário e entrega
 * o resumo pela ponte. Assim os números são sempre os do Diário, com as permissões de cada um.
 */
class AtualizarWidgetWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {

    override suspend fun doWork(): Result {
        if (!DiarioWidgetProvider.temWidgets(applicationContext)) return Result.success()
        val recebido = CompletableDeferred<String>()
        var webView: WebView? = null
        val main = Handler(Looper.getMainLooper())

        withContext(Dispatchers.Main) { webView = criarWebView(recebido) }
        val json = withTimeoutOrNull(TEMPO_MAX_MS) { recebido.await() }

        if (json == null) {
            // Sem resposta: sem sessão (mostra "iniciar sessão") ou rede/plataforma em baixo (mantém o último resumo).
            val temSessao = withContext(Dispatchers.Main) { temSessao(webView) }
            if (temSessao == false) {
                WidgetStore.marcarSemSessao(applicationContext)
                DiarioWidgetProvider.redesenharTodos(applicationContext)
            }
        }
        main.post { webView?.destroy() }
        return Result.success()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun criarWebView(recebido: CompletableDeferred<String>): WebView {
        val wv = WebView(applicationContext)
        wv.settings.javaScriptEnabled = true
        wv.settings.domStorageEnabled = true
        wv.webViewClient = WebViewClient()
        wv.addJavascriptInterface(PonteWidget(applicationContext) { recebido.complete(it) }, PonteWidget.NOME)
        // Um tamanho de ecrã de telemóvel, para a página se comportar como num smartphone.
        wv.layout(0, 0, 1080, 1920)
        wv.loadUrl(BuildConfig.SITE_URL + "#/widget/dados")
        return wv
    }

    /** null = não se sabe (a página nem carregou). */
    private suspend fun temSessao(wv: WebView?): Boolean? {
        if (wv == null) return null
        val r = CompletableDeferred<String?>()
        wv.evaluateJavascript(
            "(function(){try{return Object.keys(localStorage).some(function(k){return /^sb-.*-auth-token$/.test(k)})?'1':'0'}catch(e){return ''}})()"
        ) { r.complete(it) }
        return when (withTimeoutOrNull(3_000) { r.await() }?.trim('"')) {
            "1" -> true
            "0" -> false
            else -> null
        }
    }

    companion object {
        private const val TEMPO_MAX_MS = 90_000L
        private const val PERIODICO = "widget-diario-periodico"
        private const val AGORA = "widget-diario-agora"

        private val comRede = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        /** De 30 em 30 minutos (o Android pode adiar quando o telemóvel está parado, para poupar bateria). */
        fun agendarPeriodico(ctx: Context) {
            val pedido = PeriodicWorkRequestBuilder<AtualizarWidgetWorker>(30, TimeUnit.MINUTES)
                .setConstraints(comRede).build()
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(PERIODICO, ExistingPeriodicWorkPolicy.KEEP, pedido)
        }

        /** Já (botão atualizar, widget novo, ao sair da app). */
        fun atualizarAgora(ctx: Context) {
            val pedido = OneTimeWorkRequestBuilder<AtualizarWidgetWorker>().setConstraints(comRede).build()
            WorkManager.getInstance(ctx).enqueueUniqueWork(AGORA, ExistingWorkPolicy.REPLACE, pedido)
        }
    }
}
