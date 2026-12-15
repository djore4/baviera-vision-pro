import EscalaBoard from '@/components/EscalaBoard';
import { VN_CONFIG } from '@/lib/escala-vn';

export default function EscalaPage() {
  return <EscalaBoard config={VN_CONFIG} />;
}
