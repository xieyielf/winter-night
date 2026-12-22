import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { MeshReflectorMaterial } from '@react-three/drei'
import * as THREE from 'three'
import { TIMELINE, smooth } from '../timeline'
import { iceRoughnessTexture } from '../textures'

/** A soft pool of moonlight and warm tree-base reflection beneath the fir skirt. */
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
        float edge = 1.0 - smoothstep(0.68, 1.0, d);
        vec3 coldPool = vec3(0.45, 0.65, 0.92) * exp(-d * 3.8) * 0.16;
        vec3 warmCore = vec3(1.0, 0.80, 0.48) * exp(-d * 7.2) * 0.18;
        float alpha = (exp(-d * 3.8) * 0.16 + exp(-d * 7.2) * 0.16) * edge * uOpacity;
        gl_FragColor = vec4(coldPool + warmCore, alpha);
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

/** Seamless circular midnight frozen lake melting cleanly into the surrounding alpine ring. */
export default function Ground({ reducedMotion }: { reducedMotion: boolean }) {
  const iceRoughness = useMemo(iceRoughnessTexture, [])

  useEffect(() => () => {
    iceRoughness.dispose()
  }, [iceRoughness])

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.18, 0]}>
        <circleGeometry args={[58, 72]} />
        <MeshReflectorMaterial
          mirror={0.72}
          blur={[340, 120]}
          resolution={512}
          mixBlur={0.94}
          mixStrength={0.82}
          roughness={0.74}
          roughnessMap={iceRoughness}
          metalness={0.36}
          color="#1a2740"
          depthScale={0.24}
          minDepthThreshold={0.2}
          maxDepthThreshold={1.4}
        />
      </mesh>
      <TreeGlow reducedMotion={reducedMotion} />
    </group>
  )
}
