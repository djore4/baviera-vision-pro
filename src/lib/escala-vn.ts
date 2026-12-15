import type { EscalaConfig } from '@/components/EscalaBoard';

/* Escala VN — equipa com Genius + vendedores. */
export const VN_CONFIG: EscalaConfig = {
  storagePath: 'escala-teste.json',
  defaultTeam: [
    { id: 'JD', initials: 'JD', kind: 'PG' },
    { id: 'BR', initials: 'BR', kind: 'VEND' },
    { id: 'FS', initials: 'FS', kind: 'VEND' },
    { id: 'NC', initials: 'NC', kind: 'VEND' },
    { id: 'PM', initials: 'PM', kind: 'VEND' },
  ],
  addMembers: [{ id: 'PF', initials: 'PF', kind: 'VEND' }], // Pedro Ferreirinha (entra no lugar do TS)
  typologies: ['Genius', 'STAND', 'APOIO', 'LIVRE', 'FOLGAS', 'FÉRIAS', 'FORMAÇÃO'],
  workTypologies: ['Genius', 'STAND', 'APOIO', 'LIVRE'],
  hasGenius: true,
  tabKey: 'escala',
  editableByAll: true, // na escala VN qualquer pessoa pode alterar
};
