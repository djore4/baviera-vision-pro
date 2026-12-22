import { describe, it, expect } from 'vitest';
import { casarAnuncio, ordenarFotos, urlAnuncio, type ViaturaSite } from '../../supabase/functions/_shared/anuncios-caetano';

const v = (over: Partial<ViaturaSite> = {}): ViaturaSite =>
  ({ vin: 'WBA41GL050FX37725', brand: 'BMW', model: 'Serie 3', version: '330e Auto', licensePlate: 'CM56NB', pricePvp: 63990, ...over });

describe('ligar os demos aos anúncios de caetano.pt', () => {
  it('casa pela matrícula, com ou sem hífenes, e com o chassis curto ou completo', () => {
    for (const chassis of ['FX37725', 'WBA41GL050FX37725']) {
      expect(casarAnuncio({ matricula: 'CM-56-NB', chassis }, [v(), v({ vin: 'X', licensePlate: 'AA00AA' })])).toMatchObject({ por: 'matricula', viatura: { vin: 'WBA41GL050FX37725' } });
    }
  });
  it('sem a matrícula certa no site, casa pelo chassis', () => {
    for (const licensePlate of ['CM5600', null]) {
      expect(casarAnuncio({ matricula: 'CM-56-NB', chassis: 'FX37725' }, [v({ licensePlate })])?.por).toBe('chassis');
    }
  });
  it('recusa a mesma matrícula com outro chassis, e chassis curtos ou repetidos', () => {
    expect(casarAnuncio({ matricula: 'CM-56-NB', chassis: 'ZZ99999' }, [v()])).toBeNull();
    expect(casarAnuncio({ matricula: null, chassis: '37725' }, [v()])).toBeNull();
    expect(casarAnuncio({ matricula: null, chassis: 'FX37725' }, [v(), v({ vin: 'WBA00000000FX37725' })])).toBeNull();
    expect(casarAnuncio({ matricula: '', chassis: 'FX00000' }, [v({ licensePlate: '' })])).toBeNull();
  });
  it('constrói o endereço como o site', () => {
    expect(urlAnuncio(v())).toBe('https://caetano.pt/pesquisa/bmw-serie-3-330e-auto-wba41gl050fx37725/');
    expect(urlAnuncio(v({ model: 'Série 2', version: '3.0 M2 Auto' }))).toContain('/bmw-serie-2-30-m2-auto-');
  });
  it('fotos: a principal primeiro, por prioridade, sem repetidas e só https', () => {
    expect(ordenarFotos([
      { url: 'https://a/3.jpg', priority: 3 }, { url: 'https://a/2.jpg', priority: 2 }, { url: 'https://a/2.jpg', priority: 4 },
      { url: 'http://a/x.jpg', priority: 1 }, { url: 'https://a/m.webp', urlThumbnail: 'https://a/t.webp', main: true, priority: 9 },
    ])).toEqual({ fotos: ['https://a/m.webp', 'https://a/2.jpg', 'https://a/3.jpg'], miniatura: 'https://a/t.webp' });
    expect(ordenarFotos([])).toEqual({ fotos: [], miniatura: null });
  });
});
