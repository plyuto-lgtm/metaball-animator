import { render } from 'preact';
import { App } from './App';
import { project } from './model/store';
import { hydrateProjects } from './model/projects';
import { startOnboarding } from './components/Onboarding';
import './styles/global.css';
import './styles/timeline.css';
import './styles/panels.css';
import './styles/onboarding.css';
import './model/theme';

// Restore the user's saved projects (and the last-open one) from
// localStorage before the first render — otherwise the in-memory default
// would briefly paint over their work.
hydrateProjects();

// Dev-only: expose the project signal so a developer can grab the current
// scene+animation and bake it into createDefaultProject() without losing
// it on reload. Call `__dumpProject()` in the console to print a TS
// snippet ready to paste in.
if (import.meta.env.DEV) {
  (window as any).__project = project;
  (window as any).__startOnboarding = () => {
    localStorage.removeItem('metaballer:onboarded');
    startOnboarding();
  };
  (window as any).__dumpProject = () => {
    const p = project.value;
    const out = JSON.stringify(p, null, 2);
    console.log(out);
    return out;
  };
}

render(<App />, document.getElementById('app')!);
