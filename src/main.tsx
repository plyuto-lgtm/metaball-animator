import { render } from 'preact';
import { App } from './App';
import './styles/global.css';
import './styles/timeline.css';
import './styles/panels.css';

render(<App />, document.getElementById('app')!);
