import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const PARTICLE_COUNT = 18000;
const FORMATION_DURATION = 4.5;
const CRACK_DURATION = 0.65;
const SHATTER_DURATION = 1.7;

interface ParticleHeartProps {
  hits: number;
  shatter: boolean;
}

interface CrackData {
  curve: THREE.CatmullRomCurve3;
  direction: THREE.Vector3;
  strength: number;
  rotation: number;
}

function createCrackPaths(): CrackData[] {
  const paths: CrackData[] = [];

  const boundaryAngles = [
    0.35, 0.85, 1.45, 2.0,
    2.65, 3.5, 4.2, 5.0,
  ];

  const mainCurves: THREE.CatmullRomCurve3[] = [];

  boundaryAngles.forEach((t, index) => {
    const x = 16 * Math.pow(Math.sin(t), 3);

    const y =
      13 * Math.cos(t) -
      5 * Math.cos(2 * t) -
      2 * Math.cos(3 * t) -
      Math.cos(4 * t);

    const start = new THREE.Vector3(
      x * 0.22,
      y * 0.22,
      0.27
    );

    const middle = start.clone().multiplyScalar(0.65);
    const inner = start.clone().multiplyScalar(0.32);

    const centre = new THREE.Vector3(
      (Math.random() - 0.5) * 0.25,
      (Math.random() - 0.5) * 0.25,
      0.27
    );

    middle.x += Math.sin(index * 2.4) * 0.07;
    middle.y += Math.cos(index * 1.7) * 0.08;

    inner.x += Math.sin(index * 3.1) * 0.05;
    inner.y += Math.cos(index * 2.2) * 0.05;

    const curve = new THREE.CatmullRomCurve3([
      start,
      middle,
      inner,
      centre,
    ]);

    mainCurves.push(curve);

    paths.push({
      curve,
      direction: start.clone().normalize(),
      strength: 2.5 + Math.random() * 3,
      rotation: (Math.random() - 0.5) * 1.2,
    });
  });

  // Branches connect neighbouring cracks inside the heart.
  mainCurves.forEach((main, index) => {
    const next = (index + 1) % mainCurves.length;
    const neighbour = mainCurves[next];

    const branchCount = index % 2 === 0 ? 2 : 1;

    for (let b = 0; b < branchCount; b++) {
      const startT = 0.25 + b * 0.16;
      const start = main.getPoint(startT);
      const end = neighbour.getPoint(0.48 + b * 0.08);

      const side = (index + b) % 2 === 0 ? 1 : -1;

      const offset = new THREE.Vector3(
        -Math.sin(index * 1.7) * 0.12 * side,
        Math.cos(index * 2.1) * 0.14 * side,
        0
      );

      const middle = start.clone()
        .lerp(end, 0.5)
        .add(offset);

      middle.multiplyScalar(0.94);
      middle.z = 0.29;

      const branch = new THREE.CatmullRomCurve3([
        start,
        middle,
        end,
      ]);

      paths.push({
        curve: branch,
        direction: start.clone().normalize(),
        strength: 2 + Math.random() * 2.5,
        rotation: (Math.random() - 0.5) * 1.8,
      });
    }
  });

  return paths;
}

function CrackLines({
  hits,
  shatter,
}: {
  hits: number;
  shatter: boolean;
}) {
  const pieceRefs = useRef<(THREE.Group | null)[]>([]);

  const shatterStart = useRef<number | null>(null);
  const previousShatter = useRef(false);

  const pathData = useMemo(() => createCrackPaths(), []);

  const revealTimes = useRef<number[]>(
    pathData.map(() => -1)
  );

  const completed = useRef<boolean[]>(
    pathData.map(() => false)
  );

  const fragmentData = useMemo(() => {
    const PARTICLES_PER_PATH = 110;
    const total = pathData.length * PARTICLES_PER_PATH;

    const positions = new Float32Array(total * 3);
    const origins = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const directions = new Float32Array(total * 3);
    const strengths = new Float32Array(total);
    const alpha = new Float32Array(total);

    pathData.forEach((path, pathIndex) => {
      for (let j = 0; j < PARTICLES_PER_PATH; j++) {
        const index = pathIndex * PARTICLES_PER_PATH + j;
        const i3 = index * 3;

        const point = path.curve.getPoint(
          j / (PARTICLES_PER_PATH - 1)
        );

        origins[i3] = point.x;
        origins[i3 + 1] = point.y;
        origins[i3 + 2] = point.z;

        positions[i3] = point.x;
        positions[i3 + 1] = point.y;
        positions[i3 + 2] = point.z;

        sizes[index] = 0.12 + Math.random() * 0.12;

        const dx = Math.random() - 0.5;
        const dy = Math.random() - 0.5;
        const dz = Math.random() - 0.5;
        const length = Math.hypot(dx, dy, dz) || 1;

        directions[i3] = dx / length;
        directions[i3 + 1] = dy / length;
        directions[i3 + 2] = dz / length;

        strengths[index] = 1.5 + Math.random() * 3.5;
        alpha[index] = 0;
      }
    });

    return {
      positions,
      origins,
      sizes,
      directions,
      strengths,
      alpha,
      particlesPerPath: PARTICLES_PER_PATH,
    };
  }, [pathData]);

  const fragmentGeometry = useMemo(() => {
    const geometry = new THREE.BufferGeometry();

    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(fragmentData.positions, 3)
    );

    geometry.setAttribute(
      "aSize",
      new THREE.BufferAttribute(fragmentData.sizes, 1)
    );

    geometry.setAttribute(
      "aAlpha",
      new THREE.BufferAttribute(fragmentData.alpha, 1)
    );

    return geometry;
  }, [fragmentData]);

  const fragmentMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,

        vertexShader: `
          attribute float aSize;
          attribute float aAlpha;

          varying float vAlpha;

          void main() {
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);

            gl_Position = projectionMatrix * mvPosition;
            gl_PointSize = aSize * (95.0 / -mvPosition.z);

            vAlpha = aAlpha;
          }
        `,

        fragmentShader: `
          varying float vAlpha;

          void main() {
            vec2 p = gl_PointCoord - vec2(0.5);
            float d = length(p);

            float core = 1.0 - smoothstep(0.08, 0.3, d);
            float glow = 1.0 - smoothstep(0.12, 0.5, d);

            vec3 gold = vec3(1.0, 0.55, 0.08);
            vec3 hotGold = vec3(1.0, 0.94, 0.65);

            vec3 color = mix(gold, hotGold, core * 0.8);
            float alpha = max(core, glow * 0.8) * vAlpha;

            gl_FragColor = vec4(color, alpha);
          }
        `,
      }),
    []
  );

  const geometries = useMemo(
    () =>
      pathData.map((path) => {
        const glow = new THREE.TubeGeometry(
          path.curve,
          64,
          0.045,
          7,
          false
        );

        const core = new THREE.TubeGeometry(
          path.curve,
          64,
          0.012,
          6,
          false
        );

        glow.setDrawRange(0, 0);
        core.setDrawRange(0, 0);

        return { glow, core };
      }),
    [pathData]
  );

  const glowMaterials = useMemo(
    () =>
      pathData.map(
        () =>
          new THREE.MeshBasicMaterial({
            color: "#ff9f24",
            transparent: true,
            opacity: 0.8,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false,
          })
      ),
    [pathData]
  );

  const coreMaterials = useMemo(
    () =>
      pathData.map(
        () =>
          new THREE.MeshBasicMaterial({
            color: "#fff0a6",
            transparent: true,
            opacity: 1,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false,
          })
      ),
    [pathData]
  );

  useFrame((state) => {
    const elapsed = state.clock.getElapsedTime();

    // Start crack shatter only when App confirms the final delay.
    if (shatter && !previousShatter.current) {
      shatterStart.current = elapsed;
      previousShatter.current = true;
    }

    const heartFormed = elapsed >= FORMATION_DURATION;

    // Number of crack paths unlocked by confirmed impacts.
    const unlocked =
      hits < 1 ? 0 :
      hits < 3 ? 3 :
      hits < 5 ? 5 :
      hits < 7 ? 10 :
      pathData.length;

    // Never reveal cracks before the heart has formed.
    // Previously revealed paths retain their original reveal times.
    if (heartFormed && shatterStart.current === null) {
      for (let i = 0; i < pathData.length; i++) {
        if (i < unlocked && revealTimes.current[i] === -1) {
          revealTimes.current[i] = elapsed;
        }
      }
    }

    const shatterElapsed =
      shatterStart.current === null
        ? 0
        : elapsed - shatterStart.current;

    const shatterProgress =
      shatterStart.current === null
        ? 0
        : Math.min(shatterElapsed / SHATTER_DURATION, 1);

    pathData.forEach((path, index) => {
      const revealTime = revealTimes.current[index];
      const { glow, core } = geometries[index];

      if (revealTime === -1) {
        glow.setDrawRange(0, 0);
        core.setDrawRange(0, 0);
        return;
      }

      let progress = completed.current[index]
        ? 1
        : Math.min(
            (elapsed - revealTime) / CRACK_DURATION,
            1
          );

      if (progress >= 1) {
        completed.current[index] = true;
        progress = 1;
      }

      const glowCount = glow.index?.count ?? 0;
      const coreCount = core.index?.count ?? 0;

      glow.setDrawRange(
        0,
        Math.floor(glowCount * progress)
      );

      core.setDrawRange(
        0,
        Math.floor(coreCount * progress)
      );

      const pulse =
        0.85 + Math.sin(elapsed * 4 + index) * 0.15;

      glowMaterials[index].opacity =
        shatterStart.current === null ? 0.8 * pulse : 0;

      coreMaterials[index].opacity =
        shatterStart.current === null ? 1 : 0;

      const piece = pieceRefs.current[index];

      if (piece && shatterStart.current !== null) {
        piece.visible = false;
      }
    });

    const fragmentPositions =
      fragmentGeometry.attributes.position.array as Float32Array;

    const fragmentAlpha =
      fragmentGeometry.attributes.aAlpha.array as Float32Array;

    const perPath = fragmentData.particlesPerPath;

    for (let pathIndex = 0; pathIndex < pathData.length; pathIndex++) {
      const revealTime = revealTimes.current[pathIndex];

      for (let j = 0; j < perPath; j++) {
        const index = pathIndex * perPath + j;
        const i3 = index * 3;

        if (shatterStart.current === null || revealTime === -1) {
          fragmentAlpha[index] = 0;
          continue;
        }

        const ox = fragmentData.origins[i3];
        const oy = fragmentData.origins[i3 + 1];
        const oz = fragmentData.origins[i3 + 2];

        const force =
          shatterProgress * fragmentData.strengths[index];

        fragmentPositions[i3] =
          ox + fragmentData.directions[i3] * force;

        fragmentPositions[i3 + 1] =
          oy + fragmentData.directions[i3 + 1] * force;

        fragmentPositions[i3 + 2] =
          oz + fragmentData.directions[i3 + 2] * force;

        fragmentAlpha[index] =
          Math.max(0, 1 - shatterProgress * 0.35);
      }
    }

    fragmentGeometry.attributes.position.needsUpdate = true;
    fragmentGeometry.attributes.aAlpha.needsUpdate = true;
  });

  return (
    <group renderOrder={10}>
      {pathData.map((path, index) => (
        <group
          key={index}
          ref={(element) => {
            pieceRefs.current[index] = element;
          }}
        >
          <mesh
            geometry={geometries[index].glow}
            material={glowMaterials[index]}
            renderOrder={10}
          />

          <mesh
            geometry={geometries[index].core}
            material={coreMaterials[index]}
            renderOrder={11}
          />
        </group>
      ))}

      <points
        geometry={fragmentGeometry}
        material={fragmentMaterial}
        renderOrder={12}
      />
    </group>
  );
}

export default function ParticleHeart({
  hits,
  shatter,
}: ParticleHeartProps) {
  const pointsRef = useRef<THREE.Points>(null);
  const { viewport } = useThree();

  const shatterStart = useRef<number | null>(null);
  const previousShatter = useRef(false);

  const particleData = useMemo(() => {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const scatter = new Float32Array(PARTICLE_COUNT * 3);
    const targets = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);

    const angles = new Float32Array(PARTICLE_COUNT);
    const radii = new Float32Array(PARTICLE_COUNT);
    const speeds = new Float32Array(PARTICLE_COUNT);
    const directions = new Float32Array(PARTICLE_COUNT);

    const shatterDirections = new Float32Array(
      PARTICLE_COUNT * 3
    );

    const shatterStrength = new Float32Array(PARTICLE_COUNT);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;

      const t = Math.random() * Math.PI * 2;
      const fill = Math.sqrt(Math.random());

      const x = 16 * Math.pow(Math.sin(t), 3);

      const y =
        13 * Math.cos(t) -
        5 * Math.cos(2 * t) -
        2 * Math.cos(3 * t) -
        Math.cos(4 * t);

      targets[i3] = x * fill * 0.22;
      targets[i3 + 1] = y * fill * 0.22;
      targets[i3 + 2] = (Math.random() - 0.5) * 0.35;

      scatter[i3] =
        (Math.random() - 0.5) * viewport.width * 2.5;

      scatter[i3 + 1] =
        (Math.random() - 0.5) * viewport.height * 2.5;

      scatter[i3 + 2] =
        (Math.random() - 0.5) * 5;

      positions[i3] = scatter[i3];
      positions[i3 + 1] = scatter[i3 + 1];
      positions[i3 + 2] = scatter[i3 + 2];

      sizes[i] = 0.35 + Math.random() * 0.25;

      angles[i] = Math.random() * Math.PI * 2;
      radii[i] = 1.5 + Math.random() * 3;
      speeds[i] = 1.5 + Math.random() * 2;

      directions[i] =
        Math.random() > 0.5 ? 1 : -1;

      const dx = Math.random() - 0.5;
      const dy = Math.random() - 0.5;
      const dz = Math.random() - 0.5;

      const length =
        Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

      shatterDirections[i3] = dx / length;
      shatterDirections[i3 + 1] = dy / length;
      shatterDirections[i3 + 2] = dz / length;

      shatterStrength[i] = 1.5 + Math.random() * 4;
    }

    return {
      positions,
      scatter,
      targets,
      sizes,
      angles,
      radii,
      speeds,
      directions,
      shatterDirections,
      shatterStrength,
    };
  }, [viewport.width, viewport.height]);

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();

    geo.setAttribute(
      "position",
      new THREE.BufferAttribute(particleData.positions, 3)
    );

    geo.setAttribute(
      "aSize",
      new THREE.BufferAttribute(particleData.sizes, 1)
    );

    return geo;
  }, [particleData]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,

        vertexShader: `
          attribute float aSize;

          varying float vAlpha;

          void main() {
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);

            gl_Position = projectionMatrix * mvPosition;
            gl_PointSize = aSize * (95.0 / -mvPosition.z);

            vAlpha = 0.9;
          }
        `,

        fragmentShader: `
          varying float vAlpha;

          void main() {
            vec2 p = gl_PointCoord - vec2(0.5);
            float d = length(p);

            float core = 1.0 - smoothstep(0.12, 0.35, d);
            float glow = 1.0 - smoothstep(0.15, 0.5, d);

            vec3 red = vec3(1.0, 0.015, 0.055);

            float alpha = max(core, glow * 0.75) * vAlpha;

            gl_FragColor = vec4(red, alpha);
          }
        `,
      }),
    []
  );

  useFrame((state) => {
    if (!pointsRef.current) return;

    const elapsed = state.clock.getElapsedTime();

    const formation = Math.min(
      elapsed / FORMATION_DURATION,
      1
    );

    const easedFormation =
      1 - Math.pow(1 - formation, 3);

    // Start heart shatter only on the explicit signal.
    if (shatter && !previousShatter.current) {
      shatterStart.current = elapsed;
      previousShatter.current = true;
    }

    const positions = geometry.attributes.position
      .array as Float32Array;

    const shatterElapsed =
      shatterStart.current === null
        ? 0
        : elapsed - shatterStart.current;

    const shatterProgress =
      shatterStart.current === null
        ? 0
        : Math.min(shatterElapsed / SHATTER_DURATION, 1);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;

      const tx = particleData.targets[i3];
      const ty = particleData.targets[i3 + 1];
      const tz = particleData.targets[i3 + 2];

      let x: number;
      let y: number;
      let z: number;

      if (formation < 1) {
        const vortexAngle =
          particleData.angles[i] +
          elapsed *
            particleData.speeds[i] *
            particleData.directions[i];

        const vortexRadius =
          particleData.radii[i] * (1 - easedFormation);

        const vortexX =
          Math.cos(vortexAngle) * vortexRadius;

        const vortexY =
          Math.sin(vortexAngle) * vortexRadius;

        x = THREE.MathUtils.lerp(
          particleData.scatter[i3],
          tx + vortexX,
          easedFormation
        );

        y = THREE.MathUtils.lerp(
          particleData.scatter[i3 + 1],
          ty + vortexY,
          easedFormation
        );

        z = THREE.MathUtils.lerp(
          particleData.scatter[i3 + 2],
          tz,
          easedFormation
        );
      } else {
        x = tx;
        y = ty;
        z = tz;
      }

      if (shatterStart.current !== null) {
        const strength = particleData.shatterStrength[i];
        const direction = particleData.shatterDirections;
        const force = shatterProgress * strength;

        x += direction[i3] * force;
        y += direction[i3 + 1] * force;
        z += direction[i3 + 2] * force;
      }

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;
    }

    geometry.attributes.position.needsUpdate = true;
  });

  return (
    <>
      <points
        ref={pointsRef}
        geometry={geometry}
        material={material}
      />

      <CrackLines
        hits={hits}
        shatter={shatter}
      />
    </>
  );
}