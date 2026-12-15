/* Cores e rótulos dos estados VN (WIP VN e Negócio VN). O valor guardado mantém-se sem acento. */
export const STATUS_COLORS: Record<string, string> = { Retail: '#1C69D4', Matricula: '#06B6D4', Carteira: '#F59E0B' };
export const STATUS_LABELS: Record<string, string> = { Retail: 'Retail', Matricula: 'Matrícula', Carteira: 'Carteira' };

/* Método de pagamento (FIN): cor própria de cada método; os restantes pela paleta. */
export const FIN_COLORS: Record<string, string> = { PP: '#1C69D4', FS: '#16A34A', Fext: '#F59E0B', Fint: '#8B5CF6' };
export const FIN_NA_COLOR = '#94A3B8';
const PALETA = ['#1C69D4', '#16A34A', '#DC2626', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4', '#F97316', '#84CC16', '#6366F1'];
/** Cor de um método de pagamento na posição `i` do gráfico (como na WIP VN). */
export const finCor = (nome: string, i: number) => (nome === 'N/A' ? FIN_NA_COLOR : FIN_COLORS[nome] ?? PALETA[i % PALETA.length]);
