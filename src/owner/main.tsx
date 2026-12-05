import { createRoot } from 'react-dom/client';
import '../index.css';
import { OwnerApp } from './OwnerApp.tsx';

createRoot(document.getElementById('owner-root')!).render(<OwnerApp />);
