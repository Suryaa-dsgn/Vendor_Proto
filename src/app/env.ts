/**
 * Prototype controls (simulated Ops) are available in `npm run dev` and in
 * `npm run build:review`. A plain `npm run build` hides them.
 */
export const DEMO_ENABLED: boolean = import.meta.env.DEV || import.meta.env.VITE_DEMO_CONTROLS === 'on';

export const DEMO_OPEN_EVENT = 'arth-demo:open';
export const openDemoControls = () => window.dispatchEvent(new CustomEvent(DEMO_OPEN_EVENT));
