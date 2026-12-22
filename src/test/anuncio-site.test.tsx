import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const { invoke, toast } = vi.hoisted(() => ({ invoke: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));
vi.mock('sonner', () => ({ toast }));

import { AnuncioSite } from '@/components/demos/AnuncioSite';
import type { Anuncio } from '@/lib/anunciosSite';

const anuncio = (over: Partial<Anuncio> = {}): Anuncio => ({
  chassis: 'FX1', url: 'https://caetano.pt/pesquisa/x/', fotos: Array.from({ length: 8 }, (_, i) => `https://a/${i}.jpg`),
  miniatura: 'https://a/t.webp', preco: 63990, matriculaSite: 'CM56NB', verificadoEm: new Date().toISOString(), ...over,
});
const linha = { chassis: 'FX1', url: 'https://caetano.pt/n/', fotos: [], miniatura: null, preco: 1, matricula_site: null, verificado_em: new Date().toISOString() };
const abrir = (a?: Anuncio, onAtualizado = vi.fn()) => {
  render(<AnuncioSite chassis="FX1" anuncio={a} preco={62990} matricula="CM-56-NB" onAtualizado={onAtualizado} />);
  return onAtualizado;
};

beforeEach(() => { invoke.mockReset(); invoke.mockResolvedValue({ data: { anuncio: linha }, error: null }); toast.success.mockReset(); toast.error.mockReset(); });

describe('anúncio do site na ficha do demo', () => {
  it('mostra o link, as fotos e a diferença de preço; consultado há pouco, não volta a consultar', () => {
    abrir(anuncio());
    expect(screen.getByRole('link', { name: 'Ver anúncio' }).getAttribute('href')).toBe('https://caetano.pt/pesquisa/x/');
    expect(screen.getAllByRole('button', { name: /Abrir foto/ })).toHaveLength(6);
    expect(screen.getByText('+2')).toBeTruthy();
    expect(screen.getByText(/acima do PVP Final/).textContent).toMatch(/1.?000 €/);
    expect(invoke).not.toHaveBeenCalled();
  });
  it('ao abrir a ficha consulta o site se nunca foi consultado ou se já passou o prazo', async () => {
    const f1 = abrir(undefined);
    await waitFor(() => expect(f1).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://caetano.pt/n/' })));
    abrir(anuncio({ verificadoEm: new Date(Date.now() - 3600_000).toISOString() }));
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
    expect(toast.success).not.toHaveBeenCalled();
  });
  it('o botão força a consulta e mostra o erro da função', async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { json: async () => ({ error: 'O site respondeu 500.' }) } } });
    abrir(anuncio());
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('O site respondeu 500.'));
    expect(screen.getByRole('link', { name: 'Ver anúncio' })).toBeTruthy();
  });
  it('avisa quando a matrícula do anúncio é outra', () => {
    abrir(anuncio({ matriculaSite: 'CM5600' }));
    expect(screen.getByText(/encontrado pelo chassis/)).toBeTruthy();
  });
  it('percorre as fotos em grande', () => {
    abrir(anuncio());
    fireEvent.click(screen.getByRole('button', { name: 'Abrir foto 1 de 8' }));
    fireEvent.click(screen.getByRole('button', { name: 'Foto anterior' }));
    expect(screen.getByText('8 / 8')).toBeTruthy();
  });
});
