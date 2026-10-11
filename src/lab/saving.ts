import { Notification } from '@jupyterlab/apputils';
import type { TranslationBundle } from '@jupyterlab/translation';
import { EXTENSION_ID, NOTIFICATION_MS } from './constants';
import { errorText } from './messages';
import type { IDocumentAdapter } from './sources';
import { Timer } from './timer';

export const SAVE_TIMEOUT_MS = 15_000;

function tell(show: () => void): void {
  try {
    show();
  } catch (error) {
    console.error(`${EXTENSION_ID}: reporting a save outcome failed.`, error);
  }
}

function warnSlow(trans: TranslationBundle): void {
  const message = trans.__(
    'The edit was applied, but the server did not answer in time. It may still be saving.'
  );
  tell(() => Notification.warning(message, { autoClose: NOTIFICATION_MS }));
}

function reportFailure(trans: TranslationBundle, error: unknown): void {
  console.error(`${EXTENSION_ID}: saving failed.`, error);
  const message = trans.__(
    'The edit was applied but saving failed. %1',
    errorText(error)
  );
  tell(() => Notification.error(message, { autoClose: NOTIFICATION_MS }));
}

class SaveWatch {
  private readonly _slow = new Timer();

  constructor(
    private readonly _adapter: IDocumentAdapter,
    private readonly _trans: TranslationBundle
  ) {}

  async run(): Promise<void> {
    try {
      this._slow.start(() => warnSlow(this._trans), SAVE_TIMEOUT_MS);
      await this._adapter.save();
    } catch (error) {
      reportFailure(this._trans, error);
    } finally {
      this._slow.dispose();
    }
  }
}

/**
 * Saves without making the caller wait. A server that does not answer in
 * time gets one warning, and a save that fails, however late, gets one
 * error, so nothing is reported twice and nothing goes unreported.
 */
export function saveInBackground(
  adapter: IDocumentAdapter,
  trans: TranslationBundle
): void {
  void new SaveWatch(adapter, trans).run();
}
