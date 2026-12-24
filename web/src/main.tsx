import { configureTextBuilder } from 'troika-three-text';
import sceneFont from './embed/scene.woff?inline';
import './fonts.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// 3D labels: use the embedded font, never the default CDN one.
configureTextBuilder({ defaultFontURL: sceneFont, useWorker: false });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
