import { useCallback, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Lightformer, OrbitControls } from '@react-three/drei'
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import treesPaintingUrl from './assets/trees.jpg'
import CameraRig from './scene/CameraRig'
import Fireworks from './scene/Fireworks'
import Greeting from './scene/Greeting'
import Ground from './scene/Ground'
import PaintingIntro from './scene/PaintingIntro'
import Sky from './scene/Sky'
import Snow from './scene/Snow'
import Tree from './scene/Tree'
import { preparePaintingIntroAssets, type PaintingIntroAssets } from './textures'
import { STILL_TIME, TIMELINE, smooth, usePrefersReducedMotion } from './timeline'
import './App.css'

function Moonlight({ reducedMotion }: { reducedMotion: boolean }) {
  const light = useRef<THREE.PointLight>(null)
  useFrame(({ clock }) => {
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    if (light.current) light.current.intensity = (reducedMotion ? 1 : smooth((time - 0.4) / 2.2)) * 10
  })
  return <pointLight ref={light} position={[-8, 9, -10]} color="#a9ceff" intensity={0} distance={42} />
}

function KeyFillLights({ reducedMotion }: { reducedMotion: boolean }) {
  const warmFill = useRef<THREE.DirectionalLight>(null)
  useFrame(({ clock }) => {
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    if (warmFill.current) {
      warmFill.current.intensity = (reducedMotion ? 1 : smooth((time - TIMELINE.transformScanStart) / 1.8)) * 0.85
    }
  })
  return (
    <>
      <hemisphereLight args={['#9bc2f2', '#121e30', 0.62]} />
      <ambientLight color="#7e94b8" intensity={0.28} />
      <directionalLight position={[-5, 10, 7]} color="#d8e9ff" intensity={1.45} />
      <directionalLight position={[7, 6, -4]} color="#b49cf0" intensity={0.58} />
      <directionalLight ref={warmFill} position={[2.5, 4.5, 9]} color="#ffe0ad" intensity={0} />
    </>
  )
}

function Scene({
  reducedMotion,
  paintingAssets,
  onInspectPainting,
}: {
  reducedMotion: boolean
  paintingAssets: PaintingIntroAssets | null
  onInspectPainting: () => void
}) {
  return (
    <>
      <color attach="background" args={['#040814']} />
      <fog attach="fog" args={['#070d1c', 25, 68]} />
      <KeyFillLights reducedMotion={reducedMotion} />
      <Moonlight reducedMotion={reducedMotion} />
      <Environment frames={1} resolution={128}>
        <Lightformer form="circle" intensity={3.2} color="#c4deff" position={[-6, 9, -7]} scale={7} target={[0, 3.5, 0]} />
        <Lightformer form="rect" intensity={2.1} color="#68e8c8" position={[9, 6, -9]} scale={[12, 5, 1]} target={[0, 3.5, 0]} />
        <Lightformer form="ring" intensity={3.8} color="#ffe3ad" position={[0, 3.2, 7.2]} scale={6} target={[0, 3.2, 0]} />
        <Lightformer form="circle" intensity={2.8} color="#ffeaad" position={[-2.2, 5.2, 8.5]} scale={3.6} target={[0, 3.5, 0]} />
        <Lightformer form="circle" intensity={2.4} color="#ffe394" position={[0, 9.5, 2]} scale={4} target={[0, 3.5, 0]} />
      </Environment>
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.075}
        enablePan={false}
        enableZoom
        keyEvents={false}
        autoRotate={false}
        minDistance={5}
        maxDistance={46}
        minPolarAngle={0.85}
        maxPolarAngle={1.9}
      />
      <CameraRig reducedMotion={reducedMotion} />
      <Sky reducedMotion={reducedMotion} />
      <Ground reducedMotion={reducedMotion} />
      <Snow reducedMotion={reducedMotion} />
      <PaintingIntro
        reducedMotion={reducedMotion}
        paintingAssets={paintingAssets}
        onInspectPainting={onInspectPainting}
      />
      <Tree reducedMotion={reducedMotion} />
      <Fireworks reducedMotion={reducedMotion} />
      <Greeting reducedMotion={reducedMotion} />
      <EffectComposer multisampling={2}>
        <Bloom intensity={0.95} luminanceThreshold={0.55} luminanceSmoothing={0.3} mipmapBlur />
        <Vignette offset={0.2} darkness={0.46} />
      </EffectComposer>
    </>
  )
}

export default function App() {
  const reducedMotion = usePrefersReducedMotion()
  const [paintingAssets, setPaintingAssets] = useState<PaintingIntroAssets | null>(null)
  const [inspectingPainting, setInspectingPainting] = useState(false)

  useEffect(() => {
    let cancelled = false
    let loaded: PaintingIntroAssets | null = null

    preparePaintingIntroAssets(treesPaintingUrl)
      .then((assets) => {
        if (cancelled) {
          assets.cardTexture.dispose()
          assets.cutoutTexture.dispose()
          assets.revealMap.dispose()
          return
        }
        loaded = assets
        setPaintingAssets(assets)
      })
      .catch(() => {
        // Gracefully continue if painting fails to load.
      })

    return () => {
      cancelled = true
      loaded?.cardTexture.dispose()
      loaded?.cutoutTexture.dispose()
      loaded?.revealMap.dispose()
    }
  }, [])

  useEffect(() => {
    if (!inspectingPainting) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setInspectingPainting(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [inspectingPainting])

  const openPaintingModal = useCallback(() => {
    setInspectingPainting(true)
  }, [])

  return (
    <main className="winter-night" aria-label="A realistic Christmas tree beneath a winter aurora">
      <Canvas
        dpr={[1, 1.6]}
        camera={{ position: [0, 4.35, 21.8], fov: 37, near: 0.1, far: 140 }}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping
          gl.toneMappingExposure = 1.06
        }}
      >
        <Scene
          reducedMotion={reducedMotion}
          paintingAssets={paintingAssets}
          onInspectPainting={openPaintingModal}
        />
      </Canvas>
      <div className="winter-night__grain" />
      <div className="winter-night__edge-light" />

      {inspectingPainting && paintingAssets && (
        <div
          className="painting-modal"
          role="dialog"
          aria-modal="true"
          aria-label="To: 孙晓悦 · Merry Christmas"
          onClick={() => setInspectingPainting(false)}
        >
          <div className="painting-modal__card" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="painting-modal__close"
              aria-label="关闭赏画"
              onClick={() => setInspectingPainting(false)}
            >
              ×
            </button>
            <div className="painting-modal__frame">
              <img
                className="painting-modal__img"
                src={paintingAssets.cleanedDataUrl}
                alt="Hand-painted Christmas tree keepsake"
              />
            </div>
            <p className="painting-modal__caption">To: 孙晓悦 · Merry Christmas</p>
            <p className="painting-modal__hint">点击空白处或按 Esc 返回场景</p>
          </div>
        </div>
      )}
    </main>
  )
}
