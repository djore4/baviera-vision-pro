import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, screen, fireEvent } from '@testing-library/react';

const extrairFicha = vi.fn();
vi.mock('@/lib/ficha-extrair', async orig => ({
  ...(await orig<typeof import('@/lib/ficha-extrair')>()),
  extrairFicha: (...a: unknown[]) => extrairFicha(...a),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import { FICHA_KEYS, paraFicha, validarFicheiro } from '@/lib/ficha-extrair';
import FichaMargemPage from '@/pages/FichaMargemPage';

describe('paraFicha', () => {
  it('converte para os inputs e descarta o que não é válido', () => {
    const r = paraFicha({
      docTipo: 'Contrato', docNum: '  C-2026/123 ', natureza: 'VN', modelo: 'iX1 xDrive30', pagamento: 'BMW FS',
      pvb: 45000.456, opc: 3200, ivaPct: 23, mgVarPct: 5, precoVenda: 61234.5,
      legTr: -5,                 // negativo: descartado
      isv: Number.NaN,           // inválido: descartado
      pacPct: 450,               // % absurda: descartada
      dataMatricula: '31/12/2025', // formato errado: descartado
      incerto: ['pvb', 'naoExiste', 'bsi'], notas: 'x',
    });
    expect(r.valores).toEqual({
      docTipo: 'Contrato', docNum: 'C-2026/123', natureza: 'VN', modelo: 'iX1 xDrive30', pagamento: 'BMW FS',
      pvb: '45000.46', opc: '3200', ivaPct: '23', mgVarPct: '5', precoVenda: '61234.5',
    });
    // só conta como incerto o que foi preenchido e é um campo da ficha
    expect(r.incertos).toEqual(['pvb']);
  });

  it('opções desconhecidas e nulos ficam de fora; matrícula implica viatura usada', () => {
    const r = paraFicha({ pagamento: 'Cheque', matricula: '00-AA-00', dataMatricula: '2024-05-10', natureza: null });
    expect(r.valores).toEqual({ matricula: '00-AA-00', dataMatricula: '2024-05-10', natureza: 'VD' });
  });

  it('o APOIO genérico nunca se preenche, mesmo que a leitura o devolva', () => {
    const r = paraFicha({ pvb: 1000, apoioValor: 500, apoioLabel: 'Apoio X', incerto: ['apoioValor'] } as never);
    expect(r.valores).toEqual({ pvb: '1000' });
    expect(r.incertos).toEqual([]);
  });

  it('o TIPO de cliente nunca se preenche: é do utilizador (Particular/Frotista)', () => {
    const r = paraFicha({ pvb: 1000, tipoCliente: 'Frotista' } as never);
    expect(r.valores).toEqual({ pvb: '1000' });
  });

  it('valida o ficheiro', () => {
    expect(validarFicheiro({ type: 'application/pdf', size: 1000 })).toBeNull();
    expect(validarFicheiro({ type: 'image/png', size: 1000 })).toBeNull();
    expect(validarFicheiro({ type: 'text/plain', size: 10 })).toMatch(/Formato/);
    expect(validarFicheiro({ type: 'application/pdf', size: 7 * 1024 * 1024 })).toMatch(/grande/);
    expect(validarFicheiro({ type: 'application/pdf', size: 0 })).toMatch(/vazio/);
  });
});

describe('esquema da edge function', () => {
  it('as propriedades da ferramenta são exatamente as chaves da ficha (mais "incerto" e "notas")', () => {
    const src = readFileSync('supabase/functions/ficha-extrair/index.ts', 'utf8');
    const bloco = src.slice(src.indexOf('const SCHEMA'), src.indexOf('required: ["incerto"]'));
    const props = [...bloco.matchAll(/^ {4}(\w+): /gm)].map(m => m[1]);
    expect(props.filter(p => p !== 'incerto' && p !== 'notas').sort()).toEqual([...FICHA_KEYS].sort());
  });
});

describe('Ficha de Margem', () => {
  it('não tem botão de carregar contrato (poupa créditos)', () => {
    render(<FichaMargemPage />);
    expect(screen.queryByRole('button', { name: /Carregar contrato/ })).toBeNull();
    expect(screen.queryByTestId('ficha-ficheiro')).toBeNull();
  });

  it('TIPO começa por preencher e só admite Particular ou Frotista', () => {
    render(<FichaMargemPage />);
    const tipo = () => (screen.getByText('TIPO').parentElement!.querySelector('select') as HTMLSelectElement);
    expect(tipo().value).toBe('');
    expect([...tipo().options].map(o => o.value)).toEqual(['', 'Particular', 'Frotista']);
    fireEvent.change(tipo(), { target: { value: 'Frotista' } });
    expect(tipo().value).toBe('Frotista');
    fireEvent.click(screen.getByRole('button', { name: /Limpar/ }));
    expect(tipo().value).toBe('');
  });
});
