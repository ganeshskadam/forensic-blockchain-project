import {PasswordButton} from "./AccountTools";
import {
  LayoutDashboard,
  FolderSearch,
  FileSearch,
  GitBranch,
  ShieldCheck,
  ShieldAlert,
  FileText,
  Users,
  UserPlus,
  LogOut,
} from 'lucide-react';

import { NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export default function Sidebar() {
  const { user, logoutUser } = useAuth();

  const links = [
    {
      label: 'Dashboard',
      path: '/dashboard',
      icon: LayoutDashboard,
    },
    {
      label: 'Cases',
      path: '/cases',
      icon: FolderSearch,
    },
    {
      label: 'Evidence',
      path: '/evidence',
      icon: FileSearch,
    },
    {
      label: 'Custody',
      path: '/custody',
      icon: GitBranch,
    },
    {
      label: 'Verification',
      path: '/verification',
      icon: ShieldCheck,
    },
    {
      label: 'Reports',
      path: '/reports',
      icon: FileText,
    },
  ];

if (user?.role === 'admin') {
  links.push(
    {
      label: 'Users',
      path: '/users',
      icon: Users,
    },
    {
      label: 'Case access',
      path: '/assignments',
      icon: UserPlus,
    },
    {
      label: 'Master Audit',
      path: '/audit',
      icon: ShieldAlert,
    }
  );
}

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">F</div>

        <div>
          <div className="brand-title">FORENSIC</div>
          <div className="brand-subtitle">EVIDENCE CORE</div>
        </div>
      </div>

      <div className="nav-label">OPERATIONS</div>

      <nav className="sidebar-nav">
        {links.map(({ label, path, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              `nav-item ${isActive ? 'active' : ''}`
            }
          >
            <Icon size={17} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <PasswordButton/>
        <div className="user-panel">
          <div className="user-avatar">
            {user?.role === 'admin' ? 'A' : 'I'}
          </div>

          <div className="user-info">
            <strong>{user?.email || 'UNKNOWN'}</strong>
            <span>{user?.role?.toUpperCase()}</span>
          </div>
        </div>

        <button
          className="logout-button"
          onClick={logoutUser}
        >
          <LogOut size={16} />
          TERMINATE SESSION
        </button>
      </div>
    </aside>
  );
}
