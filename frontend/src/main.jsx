import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { warmUpApi } from '@/services/apiWarmup';

// The API sleeps when idle. Start waking it while the visitor reads the first page.
warmUpApi();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
