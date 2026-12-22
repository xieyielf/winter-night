import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { MeshReflectorMaterial } from '@react-three/drei'
import * as THREE from 'three'
import { TIMELINE, smooth } from '../timeline'
import { iceRoughnessTexture } from '../textures'

/** A pool of cold moonlight with a subtle warm glow beneath the tree once formed. */
function TreeGlow({ reducedMotion }: { reducedMotion: boolean }) {
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - vec2(0.5)) * 2.0;
        float edge = 1.0 - smoothstep(0.7, 1.0, d);
        vec3 coldPool = vec3(0.66, 0.82, 1.0) * exp(-d * 4.0) * 0.24;
        vec3 warmCore = vec3(1.0, 0.82, 0.56) * exp(-d * 8.5) * 0.14;
        gl_FragColor = vec4(coldPool + warmCore, (exp(-d * 4.0) * 0.24 + exp(-d * 8.5) * 0.12) * edge * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [])

  useEffect(() => () => {
    material.dispose()
  }, [material])

  useFrame(({ clock }) => {
    material.uniforms.uOpacity.value = reducedMotion
      ? 1
      : smooth((clock.elapsedTime - TIMELINE.transformScanStart - 0.8) / 1.4)
  })

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.15, 0]} material={material}>
      <planeGeometry args={[12, 12]} />
    </mesh>
  )
}

export default function Ground({ reducedMotion }: { reducedMotion: boolean }) {
  const iceRoughness = useMemo(iceRoughnessTexture, [])

  useEffect(() => () => {
    iceRoughness.dispose()
  }, [iceRoughness])

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.18, 0]}>
        <planeGeometry args={[80, 80]} />
        <MeshReflectorMaterial
          mirror={0.68}
          blur={[280, 100]}
          resolution={512}
          mixBlur={0.92}
          mixStrength={0.78}
          roughness={0.76}
          roughnessMap={iceRoughness}
          metalness={0.42}
          color="#3b4f70"
          depthScale={0.22}
          minDepthThreshold={0.2}
          maxDepthThreshold={1.4}
        />
      </mesh>
      <TreeGlow reducedMotion={reducedMotion} />
    </group>
  )
}
