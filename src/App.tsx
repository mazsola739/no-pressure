import { useEffect, useMemo, useState } from 'react';

import { GameView } from './components/GameView';
import { loadAssets, type Assets } from './game/assets';
import { unlockOnUserGesture } from './game/audio';
import type { GameEvents } from './game/Game';
import { credits } from './game/resources';

/**
 * The app shell: loads the assets once, then mounts the game. Audio is unlocked on the first
 * user gesture. When the escape ending finishes, "THE END" is shown with the author link and the
 * about text.
 */
export function App() {
  const [assets, setAssets] = useState<Assets | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [theEnd, setTheEnd] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let removeUnlock: (() => void) | undefined;

    loadAssets().then(
      loaded => {
        if (!cancelled) {
          setAssets(loaded);
          removeUnlock = unlockOnUserGesture();
        }
      },
      (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)),
    );

    return () => {
      cancelled = true;
      removeUnlock?.();
    };
  }, []);

  const events = useMemo<GameEvents>(() => ({
    onTheEnd: () => setTheEnd(true),
  }), []);

  return (
    <>
      {assets && <GameView assets={assets} events={events} />}

      {!assets && <div className="loading">{error ?? 'LOADING'}</div>}

      {theEnd && (
        <div className="the-end">
          THE END
          {credits.url && (
            <a className="credits-link" href={credits.url} target="_blank" rel="noopener noreferrer">
              <span>{credits.label}</span> {credits.name || credits.url.replace(/^https?:\/\//, '')}
            </a>
          )}
          <p className="credits-about">{credits.about}</p>
        </div>
      )}
    </>
  );
}
