import { render } from 'preact';
import { App } from './App';
import { project } from './model/store';
import { startOnboarding } from './components/Onboarding';
import './styles/global.css';
import './styles/timeline.css';
import './styles/panels.css';
import './styles/onboarding.css';
import './model/theme';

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
