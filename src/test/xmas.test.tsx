import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { xmasAvailable, xmasDecorActive, seasonOverride, XMAS_PREF_KEY } from '@/lib/xmas';
import { XmasDecor } from '@/components/XmasDecor';
import { client } from '@/clients';
import { CLIENTS } from '@/clients';
import { useXmasDecor } from '@/hooks/use-xmas-decor';

const on = { clientEnabled: true };

describe('janela de Natal (1 a 31 de dezembro)', () => {
  it('30/11 ainda não; 1/12 às 00:00 sim', () => {
    expect(xmasDecorActive({ ...on, date: new Date(2026, 10, 30, 23, 59) })).toBe(false);
    expect(xmasDecorActive({ ...on, date: new Date(2026, 11, 1, 0, 0) })).toBe(true);
  });
  it('31/12 às 23:59 sim; 1/1 às 00:00 já não', () => {
    expect(xmasDecorActive({ ...on, date: new Date(2026, 11, 31, 23, 59) })).toBe(true);
    expect(xmasDecorActive({ ...on, date: new Date(2027, 0, 1, 0, 0) })).toBe(false);
  });
  it('vale em qualquer ano', () => {
    expect(xmasDecorActive({ ...on, date: new Date(2027, 11, 15) })).toBe(true);
    expect(xmasDecorActive({ ...on, date: new Date(2027, 6, 15) })).toBe(false);
  });
});

describe('travões', () => {
  const dec = new Date(2026, 11, 10);
  const jul = new Date(2026, 6, 10);
  it('cliente sem `seasonal` nunca decora, nem com ?season=xmas', () => {
    expect(xmasDecorActive({ clientEnabled: false, date: dec })).toBe(false);
    expect(xmasDecorActive({ clientEnabled: false, date: dec, search: '?season=xmas' })).toBe(false);
  });
  it('?season=off desliga em dezembro; ?season=xmas liga fora de época', () => {
    expect(xmasDecorActive({ ...on, date: dec, search: '?season=off' })).toBe(false);
    expect(xmasDecorActive({ ...on, date: jul, search: '?season=xmas' })).toBe(true);
    expect(seasonOverride('?season=lixo')).toBeNull();
  });
  it('a preferência pessoal desliga, mas o interruptor continua disponível', () => {
    expect(xmasDecorActive({ ...on, date: dec, pref: false })).toBe(false);
    expect(xmasAvailable({ ...on, date: dec })).toBe(true);
    expect(xmasAvailable({ ...on, date: jul })).toBe(false);
  });
});

describe('configuração por cliente', () => {
  it('a Baviera decora; o Demo não', () => {
    expect(CLIENTS.baviera.seasonal).toBe(true);
    expect(CLIENTS.demo.seasonal).toBeFalsy();
    expect(client.seasonal).toBe(true);
  });
});

function Probe() {
  const { active, pref, setPref } = useXmasDecor();
  return <button onClick={() => setPref(!pref)}>{active ? 'ativo' : 'inativo'}</button>;
}

describe('<XmasDecor />', () => {
  beforeEach(() => {
    window.localStorage.removeItem(XMAS_PREF_KEY);
    window.history.replaceState(null, '', '/?season=xmas');
  });

  it('põe data-season no <html> e a faixa; o interruptor retira-os', () => {
    const { container } = render(<><XmasDecor /><Probe /></>);
    expect(document.documentElement.dataset.season).toBe('xmas');
    expect(container.querySelector('.xmas-stripe')).toBeInTheDocument();
    // jsdom: matchMedia.matches = false → sem ecrã desktop, sem neve.
    expect(container.querySelector('.xmas-snow')).not.toBeInTheDocument();

    act(() => screen.getByRole('button').click());
    expect(screen.getByRole('button')).toHaveTextContent('inativo');
    expect(document.documentElement.dataset.season).toBeUndefined();
    expect(container.querySelector('.xmas-stripe')).not.toBeInTheDocument();
    expect(window.localStorage.getItem(XMAS_PREF_KEY)).toBe('off');
  });

  it('?season=off não mostra nada', () => {
    window.history.replaceState(null, '', '/?season=off');
    const { container } = render(<XmasDecor />);
    expect(container.querySelector('.xmas-stripe')).not.toBeInTheDocument();
    expect(document.documentElement.dataset.season).toBeUndefined();
  });
});
