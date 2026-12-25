import { FocusOnNavigate } from './components/FocusOnNavigate';
import { CoverPage } from './pages/CoverPage';
import { JoinPage } from './pages/JoinPage';
import { MessageSheet } from './pages/MessageSheet';
import { SheetPage } from './pages/SheetPage';

const pages = [
  { path: '/', element: <JoinPage /> },
  { path: '/q/:code', element: <CoverPage /> },
  { path: '/a/:attemptId', element: <SheetPage /> },
  {
    path: '*',
    element: <MessageSheet title="Page not found">This address does not lead to a quiz.</MessageSheet>,
  },
];

export const routes = [{ element: <FocusOnNavigate />, children: pages }];
