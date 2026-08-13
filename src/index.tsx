import { render } from 'solid-js/web';
import 'solid-devtools';

import { Parser } from './tmParser';

const root = document.getElementById('root');

if (import.meta.env.DEV && !(root instanceof HTMLElement)) {
  throw new Error(
    'Root element not found. Did you forget to add it to your index.html? Or maybe the id attribute got misspelled?',
  );
}

render(() => <Parser />, root!);
