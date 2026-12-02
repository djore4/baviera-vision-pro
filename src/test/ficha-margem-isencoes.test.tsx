import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FichaMargemPage from '@/pages/FichaMargemPage';

const campo = (c: string) => document.querySelector(`[data-campo="${c}"]`) as HTMLInputElement;

describe('Ficha de Margem — isenções', () => {
  it('IVA isento zera o IVA; ISV isento ignora o valor', () => {
    render(<FichaMargemPage />);
    fireEvent.change(campo('pvb'), { target: { value: '100' } });
    fireEvent.change(campo('isv'), { target: { value: '50' } });
    expect(screen.getAllByText(/184,50/).length).toBeGreaterThan(0); // (100+50)*1,23
    fireEvent.change(campo('isvEnq'), { target: { value: 'Viatura do Estado' } });
    expect(screen.getAllByText(/123,00/).length).toBeGreaterThan(0); // 100*1,23
    fireEvent.change(campo('ivaEnq'), { target: { value: 'Exportação (art. 14.º CIVA)' } });
    expect(screen.getAllByText(/100,00/).length).toBeGreaterThan(0); // PVP = 100
  });
});
