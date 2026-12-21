package pt.caetanompro.app

import android.app.Application

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        // A atualização periódica só corre se houver widgets no ecrã (o próprio worker verifica).
        AtualizarWidgetWorker.agendarPeriodico(this)
    }
}
