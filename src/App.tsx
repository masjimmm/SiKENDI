import React from 'react';
import { AppStoreProvider, useAppStore } from './context/AppStore';
import { LoginScreen } from './components/LoginScreen';
import { LayoutShell } from './components/LayoutShell';
import { DashboardView } from './components/DashboardView';
import { DocumentManagementView } from './components/DocumentManagementView';
import { ProjectView } from './components/ProjectView';
import { AccountsView } from './components/AccountsView';
import { TimesheetsView } from './components/TimesheetsView';
import { AuditLogView } from './components/AuditLogView';
import { DatabaseSyncView } from './components/DatabaseSyncView';
import { ToastContainer } from './components/ToastContainer';

const PortalRouter: React.FC = () => {
  const { currentUser, activeModule } = useAppStore();

  if (!currentUser) {
    return (
      <>
        <LoginScreen />
        <ToastContainer />
      </>
    );
  }

  return (
    <LayoutShell>
      {activeModule === 'dashboard' && <DashboardView />}
      {activeModule === 'documents' && <DocumentManagementView />}
      {activeModule === 'project' && <ProjectView />}
      {activeModule === 'accounts' && <AccountsView />}
      {activeModule === 'timesheets' && <TimesheetsView />}
      {activeModule === 'audit_log' && currentUser.role === 'admin_qr' && <AuditLogView />}
      {activeModule === 'sync_db' && <DatabaseSyncView />}
      <ToastContainer />
    </LayoutShell>
  );
};

export default function App() {
  return (
    <AppStoreProvider>
      <PortalRouter />
    </AppStoreProvider>
  );
}
