import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { registarAtividade } from '@/lib/atividade';

/* Regista a sessão (uma vez por separador do browser) e cada página aberta, para os
 * logs da administração. Não desenha nada. */
const SESSAO_KEY = 'atividade:sessao';

const WIDGET_DADOS = '/widget/dados';

export function ActivityTracker() {
  const { pathname } = useLocation();
  const ultima = useRef<string | null>(null);

  useEffect(() => {
    if (ultima.current === pathname) return;   // StrictMode e re-renders
    // O widget da app Android abre esta rota sozinho, de 30 em 30 min: não é atividade da pessoa.
    if (pathname === WIDGET_DADOS) return;
    ultima.current = pathname;
    try {
      if (!sessionStorage.getItem(SESSAO_KEY)) {
        sessionStorage.setItem(SESSAO_KEY, '1');
        void registarAtividade('sessao', pathname);
      }
    } catch { /* sessionStorage indisponível: regista só a página */ }
    void registarAtividade('pagina', pathname);
  }, [pathname]);

  return null;
}
