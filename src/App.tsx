import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './app/AppShell';
import { PasswordGate } from './app/PasswordGate';

export function App() {
  return (
    <PasswordGate>
      <Routes>
        <Route path="/case/:id" element={<AppShell />} />
        <Route path="*" element={<Navigate to="/case/demo" replace />} />
      </Routes>
    </PasswordGate>
  );
}
