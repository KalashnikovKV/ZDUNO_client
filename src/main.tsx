import '@fontsource-variable/ibm-plex-sans/wdth.css';
import '@fontsource/nanum-pen-script/latin-400.css';
import './styles/zduno.css';
import './styles/join.css';
import './styles/sheet.css';
import './styles/cover.css';
import './styles/result.css';
import { setupListeners } from '@reduxjs/toolkit/query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { App } from './App';
import { makeStore } from './store';

const root = document.getElementById('root');
if (!root) throw new Error('No #root element in index.html');

const store = makeStore();
// Lets the sheet re-read itself when the connection comes back (refetchOnReconnect).
setupListeners(store.dispatch);

createRoot(root).render(
  <StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </StrictMode>,
);
