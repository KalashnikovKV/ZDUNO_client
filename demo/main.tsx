import '@fontsource-variable/rubik/wght.css';
import '../src/styles/zduno.css';
import '../src/styles/sheet.css';
import '../src/styles/result.css';
import './demo.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { routes } from '../src/routes';
import { makeStore } from '../src/store';
import { DemoFrame } from './DemoFrame';
import { createDemoServer } from './server';

/* The demo's entry instead of src/main.tsx (vite.config.ts, mode "demo"): the same app and screens,
   with every request answered in the page. */

/** Long enough to see "Saving…", short enough not to wait. */
const DELAY_MS = 150;

const handle = createDemoServer(window.sessionStorage);
window.fetch = async (input, init) => {
  const request = new Request(input, init);
  await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
  return handle(request);
};

const root = document.getElementById('root');
if (!root) throw new Error('No #root element in index.html');

const router = createBrowserRouter([{ element: <DemoFrame />, children: routes }], {
  basename: import.meta.env.BASE_URL,
});

createRoot(root).render(
  <StrictMode>
    <Provider store={makeStore()}>
      <RouterProvider router={router} />
    </Provider>
  </StrictMode>,
);
