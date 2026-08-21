import { Activity, Radio } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';

export default function Topbar() {
  const { user } = useAuth();

  return (
    <header className="topbar">
      <div>
        <div className="topbar-path">
          FORENSIC CORE / SECURE TERMINAL
        </div>

        <div className="topbar-title">
          INVESTIGATION CONTROL SYSTEM
        </div>
      </div>

      <div className="system-status">
        <span className="status-dot" />

        <span>SYSTEM ONLINE</span>

        <Activity size={15} />

        <span className="role-tag">
          {user?.role?.toUpperCase()}
        </span>

        <Radio size={15} />
      </div>
    </header>
  );
}
