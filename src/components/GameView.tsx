import { useEffect, useRef } from 'react';

import type { Assets } from '../game/assets';
import { Game, type GameEvents } from '../game/Game';

interface GameViewProps {
  assets: Assets;
  events: GameEvents;
}

/** Mounts the 2D game on a canvas and forwards press input to it. */
export function GameView({ assets, events }: GameViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);

  // Keep the latest callbacks without restarting the game when they change.
  const eventsRef = useRef(events);
  eventsRef.current = events;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }

    const stableEvents: GameEvents = {
      onTheEnd: () => eventsRef.current.onTheEnd(),
    };
    const game = new Game(canvas, assets, stableEvents);
    gameRef.current = game;

    return () => {
      game.dispose();
      gameRef.current = null;
    };
  }, [assets]);

  const setHeld = (held: boolean) => gameRef.current?.setHeld(held);

  return (
    <>
      <canvas ref={canvasRef}>Canvas is not supported</canvas>
      <PressArea onChange={setHeld} />
    </>
  );
}

/** The invisible column over the button that takes mouse and touch input. */
function PressArea({ onChange }: { onChange: (held: boolean) => void }) {
  return (
    <div
      className="press-area"
      onMouseDown={e => e.button === 0 && onChange(true)}
      onMouseUp={e => e.button === 0 && onChange(false)}
      onTouchStart={() => onChange(true)}
      onTouchEnd={() => onChange(false)}
      onTouchCancel={() => onChange(false)}
    />
  );
}
