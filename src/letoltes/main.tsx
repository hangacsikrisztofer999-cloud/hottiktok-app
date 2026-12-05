import { createRoot } from 'react-dom/client';
import '../index.css';
import { DownloadPage } from './DownloadPage.tsx';

createRoot(document.getElementById('download-root')!).render(<DownloadPage />);
