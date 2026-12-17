import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { warmUpApi } from '@/services/apiWarmup';
import { initInstallApp } from '@/services/installApp';

// The API sleeps when idle. Start waking it while the visitor reads the first page.
warmUpApi();

// Catch the browser's install offer early so "Get the app" can use it.
initInstallApp();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
