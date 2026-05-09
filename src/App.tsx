import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './app/AppShell';

export function App() {
  return (
    <Routes>
      <Route path="/case/:id" element={<AppShell />} />
      <Route path="*" element={<Navigate to="/case/demo" replace />} />
    </Routes>
  );
}
