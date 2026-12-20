package pt.caetanompro.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * A plataforma Caetano M Pro numa WebView. O utilizador inicia sessão aqui com o email e a
 * password de sempre; o widget usa essa mesma sessão para mostrar o Diário de cada um.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private var escolherFicheiro: ValueCallback<Array<Uri>>? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        setContentView(web)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.addJavascriptInterface(PonteWidget(applicationContext), PonteWidget.NOME)

        val anfitriao = Uri.parse(BuildConfig.SITE_URL).host
        web.webViewClient = object : WebViewClient() {
            // Ligações para fora da plataforma (emails, mapas, outros sites) abrem no browser.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (url.host == anfitriao) return false
                return try { startActivity(Intent(Intent.ACTION_VIEW, url)); true } catch (_: ActivityNotFoundException) { false }
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            // Importar ficheiros e fotografias (input type=file).
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                escolherFicheiro?.onReceiveValue(null)
                escolherFicheiro = callback
                return try { startActivityForResult(params.createIntent(), PEDIDO_FICHEIRO); true }
                catch (_: ActivityNotFoundException) { escolherFicheiro = null; false }
            }
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl(urlPara(intent))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.hasExtra(EXTRA_ROTA)) web.loadUrl(urlPara(intent))
    }

    private fun urlPara(intent: Intent?): String = BuildConfig.SITE_URL + (intent?.getStringExtra(EXTRA_ROTA) ?: "")

    @Deprecated("Activity simples, sem AndroidX")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == PEDIDO_FICHEIRO) {
            escolherFicheiro?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
            escolherFicheiro = null
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    @Deprecated("Activity simples, sem AndroidX")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    // Ao sair da app (p. ex. depois de iniciar sessão ou de tratar pendentes), o widget acompanha.
    override fun onStop() {
        super.onStop()
        AtualizarWidgetWorker.atualizarAgora(applicationContext)
    }

    companion object {
        const val EXTRA_ROTA = "rota"
        private const val PEDIDO_FICHEIRO = 41
    }
}
