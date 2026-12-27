import { Link, Outlet, useLocation } from 'react-router-dom';
import { DEMO_QUIZZES } from './quizzes';

/** Says on every screen that this is a demo; on the first one, lists the codes to try. */
export function DemoFrame() {
  const { pathname } = useLocation();
  return (
    <div className="demo">
      <aside className="demo-note result-no-print" aria-label="About this demo">
        <p className="caption">Demo. Nothing you type leaves this browser.</p>
        {pathname === '/' ? (
          <div className="notice mt-3">
            <p className="font-semibold">Three quizzes to try</p>
            <ul>
              {DEMO_QUIZZES.map(({ code, title, hint }) => (
                <li key={code}>
                  <Link to={`/q/${code}`}>
                    <span className="demo-code font-semibold">{code}</span>
                    <span>
                      <span className="block underline underline-offset-2">{title}</span>
                      <span className="caption block">{hint}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </aside>
      <Outlet />
    </div>
  );
}
