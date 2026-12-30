import { useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import ParticleHeart from "./components/ParticleHeart";
import ParticleArrows from "./components/ParticleArrows";
import "./App.css";

const MAX_HITS = 10;
const FINAL_SHATTER_DELAY = 450;

export default function App() {
  const [launchCount, setLaunchCount] = useState(0);
  const [hits, setHits] = useState(0);
  const [shatter, setShatter] = useState(false);

  const confirmedHits = useRef(0);
  const shatterTimer = useRef<number | null>(null);

  function handleImpact() {
    if (confirmedHits.current >= MAX_HITS) return;

    confirmedHits.current += 1;
    const nextHits = confirmedHits.current;

    setHits(nextHits);

    // Let the tenth arrow visibly embed before shattering.
    if (nextHits === MAX_HITS) {
      shatterTimer.current = window.setTimeout(() => {
        setShatter(true);
      }, FINAL_SHATTER_DELAY);
    }
  }

  function launchArrow() {
    if (launchCount >= MAX_HITS || shatter) return;

    setLaunchCount((previous) =>
      Math.min(previous + 1, MAX_HITS)
    );
  }

  return (
    <main className="frvr">
      <header>FRVR</header>

      <section className="scene">
        <Canvas
          camera={{ position: [0, 0, 9], fov: 45 }}
          gl={{ antialias: true }}
        >
          <ParticleHeart
            hits={hits}
            shatter={shatter}
          />

          <ParticleArrows
            trigger={launchCount}
            onImpact={handleImpact}
            shatter={shatter}
          />
        </Canvas>
      </section>

      <footer>
        <div className="progress">
          <div
            className="progress-fill"
            style={{
              width: `${Math.min(hits * 10, 100)}%`,
            }}
          />
        </div>

        <p>
          {hits >= MAX_HITS ? "FOREVER" : "CLICK TO PIERCE"}
        </p>
      </footer>

      <div
        className="click-layer"
        onClick={launchArrow}
      />
    </main>
  );
}