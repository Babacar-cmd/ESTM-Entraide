import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../controllers/useOnlineStatus';

export function OfflineIndicator() {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Hors ligne — consultation des contenus en cache uniquement</span>
    </div>
  );
}
