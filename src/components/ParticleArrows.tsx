import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const ARROW_TRAVEL_TIME = 0.95;
const MAX_HITS = 10;

type ArrowData = {
  id: number;
  start: THREE.Vector3;
  target: THREE.Vector3;
  direction: THREE.Vector3;
};

function generateImpactPoints(count: number) {
  const candidates: THREE.Vector3[] = [];

  for (let i = 0; i < 5000; i++) {
    const t = Math.random() * Math.PI * 2;
    const fill = Math.sqrt(Math.random()) * 0.88;

    const x = 16 * Math.pow(Math.sin(t), 3);
    const y =
      13 * Math.cos(t) -
      5 * Math.cos(2 * t) -
      2 * Math.cos(3 * t) -
      Math.cos(4 * t);

    candidates.push(
      new THREE.Vector3(
        x * fill * 0.22,
        y * fill * 0.22,
        (Math.random() - 0.5) * 0.2
      )
    );
  }

  const selected: THREE.Vector3[] = [
    candidates[
      Math.floor(Math.random() * candidates.length)
    ].clone(),
  ];

  while (selected.length < count) {
    let bestPoint = candidates[0];
    let bestDistance = -1;

    for (const candidate of candidates) {
      let nearestDistance = Infinity;

      for (const existing of selected) {
        nearestDistance = Math.min(
          nearestDistance,
          candidate.distanceToSquared(existing)
        );
      }

      if (nearestDistance > bestDistance) {
        bestDistance = nearestDistance;
        bestPoint = candidate;
      }
    }

    selected.push(bestPoint.clone());
  }

  return selected;
}

// ----------------------------------------------------
// PROCEDURAL SOLID BLADE
// ----------------------------------------------------

function createBladeGeometry() {
  const positions: number[] = [];
  const indices: number[] = [];

  const segments = 120;
  const widthSegments = 32;

  const base = -1.03;
  const length = 1.03;
  const maxWidth = 0.16;

  function widthAt(t: number) {
    return (
      0.005 * (1 - t) +
      maxWidth * Math.pow(Math.sin(Math.PI * t), 0.9)
    );
  }

  function heightAt(t: number, across: number) {
    return (
      0.006 +
      0.05 *
        Math.pow(Math.sin(Math.PI * t), 0.85) *
        (1 - Math.abs(across))
    );
  }

  for (let side = -1; side <= 1; side += 2) {
    const offset = positions.length / 3;

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const x = base + length * t;
      const width = widthAt(t);

      for (let j = 0; j <= widthSegments; j++) {
        const across = (j / widthSegments) * 2 - 1;

        positions.push(
          x,
          across * width,
          side * heightAt(t, across)
        );
      }
    }

    for (let i = 0; i < segments; i++) {
      for (let j = 0; j < widthSegments; j++) {
        const a =
          offset + i * (widthSegments + 1) + j;
        const b = a + widthSegments + 1;

        if (side === 1) {
          indices.push(a, b, a + 1);
          indices.push(b, b + 1, a + 1);
        } else {
          indices.push(a, a + 1, b);
          indices.push(b, a + 1, b + 1);
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3)
  );

  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}

// ----------------------------------------------------
// PROCEDURAL FEATHERS
// ----------------------------------------------------

function createFeatherGeometry() {
  const shape = new THREE.Shape();

  shape.moveTo(-2.68, 0);
  shape.quadraticCurveTo(-2.48, 0.025, -2.27, 0.075);
  shape.quadraticCurveTo(-2.12, 0.085, -2.02, 0.055);
  shape.quadraticCurveTo(-2.12, 0.02, -2.20, 0);
  shape.quadraticCurveTo(-2.12, -0.02, -2.02, -0.055);
  shape.quadraticCurveTo(-2.12, -0.085, -2.27, -0.075);
  shape.quadraticCurveTo(-2.48, -0.025, -2.68, 0);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.035,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    curveSegments: 16,
  });

  geometry.translate(0, 0, -0.0175);
  geometry.computeVertexNormals();

  return geometry;
}

function createFeatherVein() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.66, 0, 0),
    new THREE.Vector3(-2.47, 0, 0),
    new THREE.Vector3(-2.25, 0, 0),
    new THREE.Vector3(-2.04, 0, 0),
  ]);

  return new THREE.TubeGeometry(curve, 24, 0.004, 5, false);
}

// ----------------------------------------------------
// SHATTER PARTICLES
// ----------------------------------------------------

function createArrowGeometry() {
  const positions: number[] = [];
  const colors: number[] = [];
  const sizes: number[] = [];
  const velocities: number[] = [];
  const alphas: number[] = [];

  const white = new THREE.Color("#ffffff");
  const warmWhite = new THREE.Color("#e8eaff");
  const brightGold = new THREE.Color("#ffe6a0");
  const bronze = new THREE.Color("#8b612f");

  function add(
    x: number,
    y: number,
    z: number,
    color: THREE.Color,
    size = 0.055
  ) {
    positions.push(x, y, z);
    colors.push(color.r, color.g, color.b);
    sizes.push(size);

    const velocity = new THREE.Vector3(
      (Math.random() - 0.5) * 3.5,
      (Math.random() - 0.5) * 3.5,
      (Math.random() - 0.5) * 3.5
    );

    velocities.push(
      velocity.x,
      velocity.y,
      velocity.z
    );

    alphas.push(1);
  }

  // Shaft fragments.
  for (let i = 0; i <= 150; i++) {
    const t = i / 150;
    const x = -2.65 + t * 1.62;

    for (let ring = 0; ring < 7; ring++) {
      const a = (ring / 7) * Math.PI * 2;

      add(
        x,
        Math.cos(a) * 0.027,
        Math.sin(a) * 0.027,
        i % 6 === 0 ? warmWhite : white,
        0.055
      );
    }
  }

  // Blade fragments.
  for (let i = 0; i < 450; i++) {
    const t = Math.random();
    const across = (Math.random() - 0.5) * 2;

    const width =
      0.005 +
      0.16 * Math.pow(Math.sin(Math.PI * t), 0.9);

    const x = -1.03 + t * 1.03;
    const y = across * width;

    const height =
      0.006 +
      0.05 *
        Math.pow(Math.sin(Math.PI * t), 0.85) *
        (1 - Math.abs(across));

    const side = Math.random() > 0.5 ? 1 : -1;

    add(
      x,
      y,
      side * height,
      Math.random() > 0.5 ? brightGold : bronze,
      0.045
    );
  }

  // Feather fragments.
  for (let feather = 0; feather < 3; feather++) {
    const angle = (feather / 3) * Math.PI * 2;

    for (let i = 0; i <= 35; i++) {
      const t = i / 35;
      const x = -2.65 + t * 0.62;
      const spread = Math.sin(t * Math.PI) * 0.075;

      add(
        x,
        Math.cos(angle) * spread,
        Math.sin(angle) * spread,
        warmWhite,
        0.055
      );
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3)
  );

  geometry.setAttribute(
    "aColor",
    new THREE.Float32BufferAttribute(colors, 3)
  );

  geometry.setAttribute(
    "aSize",
    new THREE.Float32BufferAttribute(sizes, 1)
  );

  geometry.setAttribute(
    "aVelocity",
    new THREE.Float32BufferAttribute(velocities, 3)
  );

  const alphaAttribute =
    new THREE.Float32BufferAttribute(alphas, 1);

  alphaAttribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("aAlpha", alphaAttribute);

  return geometry;
}

// ----------------------------------------------------
// ARROW COMPONENT
// ----------------------------------------------------

function ParticleArrow({
  arrow,
  shatter,
  onImpact,
}: {
  arrow: ArrowData;
  shatter: boolean;
  onImpact: (id: number) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const solidRef = useRef<THREE.Group>(null);
  const particlesRef = useRef<THREE.Points>(null);

  const progressRef = useRef(0);
  const shatterStart = useRef<number | null>(null);
  const wasShattered = useRef(false);
  const impactReported = useRef(false);

  const geometry = useMemo(
    () => createArrowGeometry(),
    []
  );

  const bladeGeometry = useMemo(
    () => createBladeGeometry(),
    []
  );

  const featherGeometry = useMemo(
    () => createFeatherGeometry(),
    []
  );

  const veinGeometry = useMemo(
    () => createFeatherVein(),
    []
  );

  const originalPositions = useMemo(
    () =>
      (
        geometry.attributes.position.array as Float32Array
      ).slice(),
    [geometry]
  );

  const rotation = useMemo(
    () =>
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(1, 0, 0),
        arrow.direction
      ),
    [arrow.direction]
  );

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;

    // Shatter only when the parent sends the final signal.
    if (shatter && !wasShattered.current) {
      wasShattered.current = true;
      shatterStart.current =
        state.clock.getElapsedTime();

      if (solidRef.current) {
        solidRef.current.visible = false;
      }

      if (particlesRef.current) {
        particlesRef.current.visible = true;
      }
    }

    if (!wasShattered.current) {
      // Stop at the target and report impact exactly once.
      if (progressRef.current < 1) {
        progressRef.current = Math.min(
          progressRef.current + delta / ARROW_TRAVEL_TIME,
          1
        );

        const raw = progressRef.current;

        const travel =
          raw < 0.78
            ? (raw / 0.78) * 0.88
            : 0.88 +
              0.12 *
                (1 -
                  Math.pow(
                    1 - (raw - 0.78) / 0.22,
                    3
                  ));

        group.position.lerpVectors(
          arrow.start,
          arrow.target,
          travel
        );

        if (raw > 0.78 && raw < 1) {
          const impact = 1 - (raw - 0.78) / 0.22;

          group.position.addScaledVector(
            arrow.direction,
            Math.sin(raw * 180) * 0.025 * impact
          );
        }

        if (raw >= 1 && !impactReported.current) {
          impactReported.current = true;

          // Notify App only after the arrow has arrived.
          onImpact(arrow.id);
        }
      }

      return;
    }

    const elapsed = Math.max(
      0,
      state.clock.getElapsedTime() -
        (shatterStart.current ?? 0)
    );

    const position =
      geometry.attributes.position.array as Float32Array;

    const velocity =
      geometry.attributes.aVelocity.array as Float32Array;

    const alpha =
      geometry.attributes.aAlpha.array as Float32Array;

    for (let i = 0; i < alpha.length; i++) {
      const index = i * 3;

      const vx = velocity[index];
      const vy = velocity[index + 1];
      const vz = velocity[index + 2];

      position[index] =
        originalPositions[index] +
        vx * elapsed +
        vx * elapsed * elapsed * 0.45;

      position[index + 1] =
        originalPositions[index + 1] +
        vy * elapsed +
        vy * elapsed * elapsed * 0.45;

      position[index + 2] =
        originalPositions[index + 2] +
        vz * elapsed +
        vz * elapsed * elapsed * 0.45;

      alpha[i] = Math.max(0, 1 - elapsed * 0.65);
    }

    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aAlpha.needsUpdate = true;

    if (elapsed > 1.7) {
      group.visible = false;
    }
  });

  return (
    <group
      ref={groupRef}
      position={arrow.start}
      quaternion={rotation}
    >
      <group ref={solidRef}>
        <ambientLight intensity={1.1} />

        <directionalLight
          position={[0, 3, 4]}
          intensity={2.2}
        />

        <directionalLight
          position={[0, -2, -3]}
          intensity={0.9}
        />

        {/* Solid metallic arrowhead */}
        <mesh
          geometry={bladeGeometry}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial
            color="#b98a48"
            metalness={0.88}
            roughness={0.3}
            clearcoat={0.45}
            clearcoatRoughness={0.25}
            side={THREE.DoubleSide}
            transparent={false}
            opacity={1}
          />
        </mesh>

        {/* Central ridge */}
        <mesh
          position={[-0.52, 0, 0.045]}
          scale={[0.47, 0.009, 0.006]}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial
            color="#f5d28c"
            metalness={0.85}
            roughness={0.25}
            transparent={false}
            opacity={1}
          />
        </mesh>

        {/* Slim solid shaft */}
        <mesh
          position={[-1.84, 0, 0]}
          rotation={[0, 0, -Math.PI / 2]}
        >
          <cylinderGeometry
            args={[0.022, 0.027, 1.68, 12]}
          />
          <meshStandardMaterial
            color="#e8e3d9"
            metalness={0.55}
            roughness={0.3}
            transparent={false}
            opacity={1}
          />
        </mesh>

        {/* Rear nock */}
        <mesh
          position={[-2.65, 0, 0]}
          rotation={[0, 0, -Math.PI / 2]}
        >
          <cylinderGeometry
            args={[0.035, 0.035, 0.1, 12]}
          />
          <meshStandardMaterial
            color="#ffce78"
            metalness={0.55}
            roughness={0.4}
            transparent={false}
            opacity={1}
          />
        </mesh>

        {/* Three opaque feathers */}
        {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map(
          (angle) => (
            <group
              key={angle}
              rotation={[angle, 0, 0]}
            >
              <mesh
                geometry={featherGeometry}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial
                  color="#ffce78"
                  metalness={0.02}
                  roughness={0.82}
                  transparent={false}
                  opacity={1}
                  depthWrite
                  side={THREE.DoubleSide}
                />
              </mesh>

              <mesh geometry={veinGeometry}>
                <meshStandardMaterial
                  color="#ffce78"
                  metalness={0}
                  roughness={0.9}
                  transparent={false}
                  opacity={1}
                />
              </mesh>
            </group>
          )
        )}

        {/* Metal collar */}
        <mesh
          position={[-1.04, 0, 0]}
          rotation={[0, 0, -Math.PI / 2]}
        >
          <cylinderGeometry
            args={[0.052, 0.052, 0.1, 16]}
          />
          <meshStandardMaterial
            color="#c99a52"
            metalness={0.9}
            roughness={0.25}
            transparent={false}
            opacity={1}
          />
        </mesh>
      </group>

      {/* Shatter particles: hidden until final shatter */}
      <points
        ref={particlesRef}
        geometry={geometry}
        visible={false}
      >
        <shaderMaterial
          transparent
          depthTest
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          vertexShader={`
            attribute float aSize;
            attribute vec3 aColor;
            attribute float aAlpha;

            varying vec3 vColor;
            varying float vAlpha;

            void main() {
              vColor = aColor;
              vAlpha = aAlpha;

              vec4 mvPosition =
                modelViewMatrix * vec4(position, 1.0);

              gl_Position =
                projectionMatrix * mvPosition;

              gl_PointSize =
                aSize * (95.0 / -mvPosition.z);
            }
          `}
          fragmentShader={`
            varying vec3 vColor;
            varying float vAlpha;

            void main() {
              vec2 p = gl_PointCoord - vec2(0.5);
              float d = length(p);

              float core =
                1.0 - smoothstep(0.08, 0.25, d);

              float glow =
                1.0 - smoothstep(0.12, 0.5, d);

              float alpha = max(core, glow * 0.75);

              gl_FragColor = vec4(
                vColor,
                alpha * vAlpha
              );
            }
          `}
        />
      </points>
    </group>
  );
}

// ----------------------------------------------------
// ARROW MANAGER
// ----------------------------------------------------

export default function ParticleArrows({
  trigger,
  onImpact,
  shatter,
}: {
  trigger: number;
  onImpact: (id: number) => void;
  shatter: boolean;
}) {
  const [arrows, setArrows] = useState<ArrowData[]>([]);
  const { camera } = useThree();

  const impactPoints = useMemo(
    () => generateImpactPoints(MAX_HITS),
    []
  );

  useEffect(() => {
    if (trigger <= 0 || trigger > MAX_HITS) return;

    const target = impactPoints[trigger - 1].clone();

    const corners = [
      new THREE.Vector2(-0.92, 0.92),
      new THREE.Vector2(0.92, 0.92),
      new THREE.Vector2(-0.92, -0.92),
      new THREE.Vector2(0.92, -0.92),
    ];

    const corner = corners[(trigger - 1) % corners.length];

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(corner, camera);

    const cameraDirection = new THREE.Vector3();
    camera.getWorldDirection(cameraDirection);

    const plane =
      new THREE.Plane().setFromNormalAndCoplanarPoint(
        cameraDirection,
        target
      );

    const intersection = new THREE.Vector3();

    raycaster.ray.intersectPlane(
      plane,
      intersection
    );

    const start = intersection.clone().addScaledVector(
      raycaster.ray.direction,
      -8
    );

    const direction = target.clone().sub(start).normalize();

    const embeddedTarget = target.clone().addScaledVector(
      direction,
      0.3
    );

    setArrows((previous) => {
      if (previous.some((arrow) => arrow.id === trigger)) {
        return previous;
      }

      return [
        ...previous,
        {
          id: trigger,
          start,
          target: embeddedTarget,
          direction,
        },
      ];
    });
  }, [trigger, camera, impactPoints]);

  return (
    <group>
      {arrows.map((arrow) => (
        <ParticleArrow
          key={arrow.id}
          arrow={arrow}
          onImpact={onImpact}
          shatter={shatter}
        />
      ))}
    </group>
  );
}