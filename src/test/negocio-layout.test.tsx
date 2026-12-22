import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

let acessos: string[] = [];
vi.mock('@/contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: (k: string) => acessos.includes(k) }) }));

import { NegocioIndex, NegocioLayout } from '@/components/negocio/NegocioLayout';

const abrir = (...k: string[]) => {
  acessos = k;
  render(
    <MemoryRouter initialEntries={['/negocio']}>
      <Routes>
        <Route path="/negocio" element={<NegocioIndex />} />
        <Route path="/negocio/entregas" element={<NegocioLayout atual="entregas"><p>pagina-entregas</p></NegocioLayout>} />
        <Route path="/negocio/funil" element={<NegocioLayout atual="funil"><p>pagina-funil</p></NegocioLayout>} />
      </Routes>
    </MemoryRouter>,
  );
  return screen.getAllByRole('link').map(l => l.textContent);
};

describe('Sub-tabs do Negócios', () => {
  it('o Funil é o segundo e abre-se nas Entregas', () => {
    expect(abrir('negocio', 'funil')).toEqual(['Entregas', 'Funil', 'Produção', 'Carteira']);
    expect(screen.getByText('pagina-entregas')).toBeTruthy();
  });

  it('sem acesso ao Funil, o sub-tab não aparece', () => {
    expect(abrir('negocio')).toEqual(['Entregas', 'Produção', 'Carteira']);
  });

  it('quem só tem o Funil vai direto para ele', () => {
    expect(abrir('funil')).toEqual(['Funil']);
    expect(screen.getByText('pagina-funil')).toBeTruthy();
  });
});
