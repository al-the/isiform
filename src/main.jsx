import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { isTransparentEmbedParams } from '../shared/engine.js';

if (
  typeof window !== 'undefined' &&
  typeof document !== 'undefined' &&
  /^\/r\/[a-zA-Z0-9_-]+/.test(window.location.pathname) &&
  isTransparentEmbedParams(window.location.search)
) {
  document.documentElement.classList.add('is-transparent-embed');
  document.body?.classList.add('is-transparent-embed');
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
