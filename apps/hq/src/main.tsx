import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/600.css';
import '@fontsource/pixelify-sans/700.css';
import '@fontsource/silkscreen/400.css';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './ui/theme.css';
import App from './app/App';
import { installTooltips } from './ui/tooltip';
import { installExternalLinks } from './ui/links';

installTooltips();
installExternalLinks();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
