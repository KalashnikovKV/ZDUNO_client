import { CoverPage } from './pages/CoverPage';
import { JoinPage } from './pages/JoinPage';
import { MessageSheet } from './pages/MessageSheet';
import { SheetPage } from './pages/SheetPage';

export const routes = [
  { path: '/', element: <JoinPage /> },
  { path: '/q/:code', element: <CoverPage /> },
  { path: '/a/:attemptId', element: <SheetPage /> },
  {
    path: '*',
    element: (
      <MessageSheet title="No quiz form at this address." backLabel="Enter a code">
        Check the link, or type the code the organizer shows.
      </MessageSheet>
    ),
  },
];
