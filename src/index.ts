import type { JupyterFrontEndPlugin } from '@jupyterlab/application';
import { createPlugins } from './lab/plugin';

export * from './tokens';

const plugins: JupyterFrontEndPlugin<unknown>[] = createPlugins();

export default plugins;
