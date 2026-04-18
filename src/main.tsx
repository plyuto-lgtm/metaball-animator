import { render } from 'preact';
import { App } from './App';
import './styles/global.css';
import './styles/timeline.css';
import './styles/panels.css';
import './model/theme';

render(<App />, document.getElementById('app')!);
