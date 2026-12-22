import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type FormEvent,
} from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Lightformer, OrbitControls } from '@react-three/drei'
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import treesPaintingUrl from './assets/trees.jpg'
import { soundEngine, type SoundEngineSnapshot } from './audio/soundEngine'
import {
  MAX_SAVED_ORNAMENTS,
  MAX_SAVED_WISHES,
  interactionBus,
  loadSavedOrnaments,
  loadSavedWishes,
  saveOrnaments,
  saveWishes,
  type OrnamentKind,
  type PlacedOrnament,
  type WishLanternItem,
} from './interaction/interactionBus'
import CameraRig from './scene/CameraRig'
import Fireworks from './scene/Fireworks'
import Greeting from './scene/Greeting'
import Ground from './scene/Ground'
import MagicCursorTrail from './scene/MagicCursorTrail'
import MusicBoxAnchor from './scene/MusicBoxAnchor'
import OrnamentDecorator from './scene/OrnamentDecorator'
import PaintingIntro from './scene/PaintingIntro'
import Sky from './scene/Sky'
import SkyInteraction from './scene/SkyInteraction'
import Snow from './scene/Snow'
import Tree from './scene/Tree'
import WishLanterns from './scene/WishLanterns'
import { preparePaintingIntroAssets, type PaintingIntroAssets } from './textures'
import { STILL_TIME, TIMELINE, smooth, usePrefersReducedMotion } from './timeline'
import './App.css'

const WISH_PRESETS = [
  '愿孙晓悦岁岁常欢愉，圣诞快乐 ✨',
  '初雪降临时，所有美好都如约而至 ❄️',
  '愿今夜的极光、烟花与星光都偏爱你 💛',
]

function InteractionDriver({
  reducedMotion,
  orbitRef,
}: {
  reducedMotion: boolean
  orbitRef: React.RefObject<ComponentRef<typeof OrbitControls> | null>
}) {
  useFrame(({ clock }, delta) => {
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    interactionBus.heroReady = reducedMotion || time >= TIMELINE.heroRevealStart
    interactionBus.step(delta)

    const controls = orbitRef.current
    if (controls) {
      const shouldEnable = interactionBus.orbitLockCount === 0
      if (controls.enabled !== shouldEnable) {
        controls.enabled = shouldEnable
      }
    }
  })
  return null
}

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
  musicPlaying,
  decorateMode,
  activeOrnamentKind,
  ornaments,
  recentOrnamentIds,
  wishes,
  recentWishIds,
  onInspectPainting,
  onPickAudioFile,
  onOpenWishComposer,
  onSelectWish,
  onToggleDecorateMode,
  onSelectOrnamentKind,
  onPlaceOrnament,
  onRemoveOrnament,
  onClearOrnaments,
}: {
  reducedMotion: boolean
  paintingAssets: PaintingIntroAssets | null
  musicPlaying: boolean
  decorateMode: boolean
  activeOrnamentKind: OrnamentKind
  ornaments: PlacedOrnament[]
  recentOrnamentIds: ReadonlySet<string>
  wishes: WishLanternItem[]
  recentWishIds: ReadonlySet<string>
  onInspectPainting: () => void
  onPickAudioFile: () => void
  onOpenWishComposer: () => void
  onSelectWish: (item: WishLanternItem) => void
  onToggleDecorateMode: () => void
  onSelectOrnamentKind: (kind: OrnamentKind) => void
  onPlaceOrnament: (y: number, angle: number, radius: number) => void
  onRemoveOrnament: (id: string) => void
  onClearOrnaments: () => void
}) {
  const orbitRef = useRef<ComponentRef<typeof OrbitControls> | null>(null)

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
        ref={orbitRef}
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
      <InteractionDriver reducedMotion={reducedMotion} orbitRef={orbitRef} />
      <CameraRig reducedMotion={reducedMotion} />
      <Sky reducedMotion={reducedMotion} />
      <Ground reducedMotion={reducedMotion} />
      <Snow reducedMotion={reducedMotion} />
      <PaintingIntro
        reducedMotion={reducedMotion}
        paintingAssets={paintingAssets}
        onInspectPainting={onInspectPainting}
      />
      <Tree reducedMotion={reducedMotion} onPlaceOrnament={onPlaceOrnament} />
      <MagicCursorTrail reducedMotion={reducedMotion} />
      <SkyInteraction reducedMotion={reducedMotion} />
      <Fireworks reducedMotion={reducedMotion} />
      <WishLanterns
        reducedMotion={reducedMotion}
        wishes={wishes}
        recentWishIds={recentWishIds}
        onOpenWishComposer={onOpenWishComposer}
        onSelectWish={onSelectWish}
      />
      <MusicBoxAnchor
        reducedMotion={reducedMotion}
        musicPlaying={musicPlaying}
        onPickAudioFile={onPickAudioFile}
      />
      <OrnamentDecorator
        reducedMotion={reducedMotion}
        decorateMode={decorateMode}
        activeKind={activeOrnamentKind}
        ornaments={ornaments}
        recentOrnamentIds={recentOrnamentIds}
        onToggleDecorateMode={onToggleDecorateMode}
        onSelectKind={onSelectOrnamentKind}
        onRemoveOrnament={onRemoveOrnament}
        onClearOrnaments={onClearOrnaments}
      />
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

  // Diegetic interactive states (zero persistent HUD controls)
  const [soundSnap, setSoundSnap] = useState<SoundEngineSnapshot>(() => soundEngine.getSnapshot())
  const [decorateMode, setDecorateMode] = useState(false)
  const [activeOrnamentKind, setActiveOrnamentKind] = useState<OrnamentKind>('bauble')
  const [ornaments, setOrnaments] = useState<PlacedOrnament[]>(() => loadSavedOrnaments())
  const [recentOrnamentIds, setRecentOrnamentIds] = useState<Set<string>>(() => new Set())

  const [wishes, setWishes] = useState<WishLanternItem[]>(() => loadSavedWishes())
  const [recentWishIds, setRecentWishIds] = useState<Set<string>>(() => new Set())
  const [wishComposerOpen, setWishComposerOpen] = useState(false)
  const [wishDraft, setWishDraft] = useState('')
  const [selectedWish, setSelectedWish] = useState<WishLanternItem | null>(null)

  const [audioDragging, setAudioDragging] = useState(false)
  const [heroSettled, setHeroSettled] = useState(false)
  const [whisperVisible, setWhisperVisible] = useState(false)
  const [toastText, setToastText] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const audioInputRef = useRef<HTMLInputElement>(null)
  const prevPlayingRef = useRef(false)

  const showEphemeralToast = useCallback((message: string, durationMs = 2800) => {
    setToastText(message)
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null
      setToastText(null)
    }, durationMs)
  }, [])

  useEffect(() => {
    interactionBus.decorateMode = decorateMode
  }, [decorateMode])

  useEffect(() => {
    const unsub = soundEngine.subscribe((snap) => {
      setSoundSnap(snap)
      if (snap.isPlaying && !prevPlayingRef.current) {
        if (snap.sourceMode === 'track') {
          showEphemeralToast(`♪ 正在伴随律动播放 · ${snap.trackName}`, 3200)
        } else {
          showEphemeralToast('♪ 冬夜八音盒已开启 · 双击八音盒或拖入音频可播 EXO《初雪》', 3800)
        }
      } else if (!snap.isPlaying && prevPlayingRef.current) {
        showEphemeralToast('音乐已轻柔暂停', 1800)
      }
      prevPlayingRef.current = snap.isPlaying
    })
    return unsub
  }, [showEphemeralToast])

  // Single 6-second whisper hint after the opening settles; vanishes forever after timeout or first interaction
  useEffect(() => {
    let dismissed = false
    const unsubInteract = interactionBus.onFirstInteraction(() => {
      dismissed = true
      setWhisperVisible(false)
    })
    const showDelay = reducedMotion ? 900 : Math.round((TIMELINE.keepsakeStart + 1.4) * 1000)
    let hideTimer: number | null = null
    const showTimer = window.setTimeout(() => {
      setHeroSettled(true)
      if (dismissed) return
      setWhisperVisible(true)
      hideTimer = window.setTimeout(() => setWhisperVisible(false), 6200)
    }, showDelay)

    return () => {
      unsubInteract()
      window.clearTimeout(showTimer)
      if (hideTimer !== null) window.clearTimeout(hideTimer)
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    }
  }, [reducedMotion])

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

  const handleResetView = useCallback(() => {
    interactionBus.requestCameraReset()
    setDecorateMode(false)
    showEphemeralToast('视角已平滑复位', 1600)
  }, [showEphemeralToast])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const isTyping = Boolean(target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT'))
      if (event.key === 'Escape') {
        if (inspectingPainting) setInspectingPainting(false)
        if (wishComposerOpen) setWishComposerOpen(false)
        if (selectedWish) setSelectedWish(null)
        if (decorateMode) setDecorateMode(false)
        return
      }
      if (!isTyping && (event.key === 'r' || event.key === 'R') && !event.metaKey && !event.ctrlKey && !event.altKey) {
        handleResetView()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [inspectingPainting, wishComposerOpen, selectedWish, decorateMode, handleResetView])

  // Window drag-and-drop for instant local EXO "The First Snow" audio playback
  useEffect(() => {
    let dragDepth = 0
    const isFileDrag = (e: DragEvent) => Boolean(e.dataTransfer?.types?.includes('Files'))

    const onDragEnter = (e: DragEvent) => {
      if (!isFileDrag(e)) return
      e.preventDefault()
      dragDepth += 1
      setAudioDragging(true)
    }
    const onDragOver = (e: DragEvent) => {
      if (!isFileDrag(e)) return
      e.preventDefault()
    }
    const onDragLeave = (e: DragEvent) => {
      if (!isFileDrag(e)) return
      dragDepth = Math.max(0, dragDepth - 1)
      if (dragDepth === 0) setAudioDragging(false)
    }
    const onDrop = (e: DragEvent) => {
      if (!isFileDrag(e)) return
      e.preventDefault()
      dragDepth = 0
      setAudioDragging(false)
      const file = e.dataTransfer?.files?.[0]
      if (!file) return
      if (!file.type.startsWith('audio/') && !/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(file.name)) {
        showEphemeralToast('请拖入 mp3 / m4a / wav 格式的音频文件', 2600)
        return
      }
      interactionBus.notifyUserInteraction()
      soundEngine.loadLocalFile(file).catch(() => {})
    }

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [showEphemeralToast])

  const openPaintingModal = useCallback(() => {
    interactionBus.notifyUserInteraction()
    setInspectingPainting(true)
  }, [])

  const triggerAudioPicker = useCallback(() => {
    audioInputRef.current?.click()
  }, [])

  const handleAudioFileSelected = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    soundEngine.loadLocalFile(file).catch(() => {})
  }, [])

  const openWishComposer = useCallback(() => {
    setWishDraft('')
    setWishComposerOpen(true)
  }, [])

  const handleLaunchWish = useCallback((event?: FormEvent) => {
    event?.preventDefault()
    const text = (wishDraft.trim() || WISH_PRESETS[0]).slice(0, 68)
    const id = `wish-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const newItem: WishLanternItem = {
      id,
      text,
      createdAt: Date.now(),
      orbitRadius: 4.1 + Math.random() * 2.4,
      targetY: 9.2 + Math.random() * 4.4,
      angleOffset: Math.random() * Math.PI * 2,
    }
    setWishes((prev) => {
      const next = [...prev, newItem].slice(-MAX_SAVED_WISHES)
      saveWishes(next)
      return next
    })
    setRecentWishIds((prev) => new Set(prev).add(id))
    setWishComposerOpen(false)
    setWishDraft('')
    soundEngine.playLanternRelease()
    showEphemeralToast('许愿天灯已绕树升空 · 点击空中天灯可随时重温', 2800)
  }, [wishDraft, showEphemeralToast])

  const toggleDecorateMode = useCallback(() => {
    setDecorateMode((prev) => {
      const next = !prev
      showEphemeralToast(
        next
          ? '挂饰百宝箱已打开 · 点击盒顶饰品选款，轻点树枝即可挂上'
          : '已合上百宝箱 · 你的专属圣诞装扮已自动保存',
        3200,
      )
      return next
    })
  }, [showEphemeralToast])

  const handlePlaceOrnament = useCallback((y: number, angle: number, radius: number) => {
    const id = `orn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const item: PlacedOrnament = {
      id,
      kind: activeOrnamentKind,
      y,
      angle,
      radius,
      seed: Math.random(),
    }
    setOrnaments((prev) => {
      const next = [...prev, item].slice(-MAX_SAVED_ORNAMENTS)
      saveOrnaments(next)
      return next
    })
    setRecentOrnamentIds((prev) => new Set(prev).add(id))
    soundEngine.playOrnamentHang(false)
  }, [activeOrnamentKind])

  const handleRemoveOrnament = useCallback((id: string) => {
    setOrnaments((prev) => {
      const next = prev.filter((item) => item.id !== id)
      saveOrnaments(next)
      return next
    })
  }, [])

  const handleClearOrnaments = useCallback(() => {
    setOrnaments([])
    saveOrnaments([])
    showEphemeralToast('已清空自挂饰品，可重新装扮', 2200)
  }, [showEphemeralToast])

  return (
    <main className="winter-night" aria-label="A realistic Christmas tree beneath a winter aurora">
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        className="visually-hidden"
        onChange={handleAudioFileSelected}
      />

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
          musicPlaying={soundSnap.isPlaying}
          decorateMode={decorateMode}
          activeOrnamentKind={activeOrnamentKind}
          ornaments={ornaments}
          recentOrnamentIds={recentOrnamentIds}
          wishes={wishes}
          recentWishIds={recentWishIds}
          onInspectPainting={openPaintingModal}
          onPickAudioFile={triggerAudioPicker}
          onOpenWishComposer={openWishComposer}
          onSelectWish={setSelectedWish}
          onToggleDecorateMode={toggleDecorateMode}
          onSelectOrnamentKind={setActiveOrnamentKind}
          onPlaceOrnament={handlePlaceOrnament}
          onRemoveOrnament={handleRemoveOrnament}
          onClearOrnaments={handleClearOrnaments}
        />
      </Canvas>
      <div className="winter-night__grain" />
      <div className="winter-night__edge-light" />

      {whisperVisible && !toastText && (
        <p className="whisper-hint" aria-live="polite">
          轻抚树冠与夜空 · 长按树身散作星河 · 点击树下八音盒、许愿灯与礼盒探索互动
        </p>
      )}

      {heroSettled && (
        <button
          type="button"
          className="reset-view-btn"
          onClick={handleResetView}
          aria-label="复位视角"
          title="复位视角 (快捷键 R)"
        >
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          <span>复位</span>
        </button>
      )}

      {toastText && (
        <p className="ephemeral-toast" aria-live="polite">
          {toastText}
        </p>
      )}

      {audioDragging && (
        <div className="audio-drop-veil" aria-live="assertive">
          <div className="audio-drop-veil__inner">
            松手即可伴随圣诞树灯律动播放（支持 EXO《初雪》等本地音频）
          </div>
        </div>
      )}

      {wishComposerOpen && (
        <div
          className="painting-modal"
          role="dialog"
          aria-modal="true"
          aria-label="放飞圣诞许愿天灯"
          onClick={() => setWishComposerOpen(false)}
        >
          <form
            className="wish-modal__card"
            onClick={(event) => event.stopPropagation()}
            onSubmit={handleLaunchWish}
          >
            <button
              type="button"
              className="painting-modal__close"
              aria-label="关闭许愿"
              onClick={() => setWishComposerOpen(false)}
            >
              ×
            </button>
            <h2 className="wish-modal__title">写下一句圣诞心愿</h2>
            <p className="wish-modal__subtitle">天灯将绕树缓缓升入极光夜空，永久珍藏</p>
            <textarea
              className="wish-modal__input"
              rows={2}
              maxLength={68}
              placeholder="写下想对孙晓悦说的话，或此刻的新年愿望..."
              value={wishDraft}
              onChange={(event) => setWishDraft(event.target.value)}
              autoFocus
            />
            <div className="wish-modal__presets">
              {WISH_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="wish-modal__chip"
                  onClick={() => setWishDraft(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
            <button type="submit" className="wish-modal__launch">
              放飞许愿天灯
            </button>
          </form>
        </div>
      )}

      {selectedWish && (
        <div
          className="painting-modal"
          role="dialog"
          aria-modal="true"
          aria-label="许愿天灯寄语"
          onClick={() => setSelectedWish(null)}
        >
          <div className="wish-modal__card wish-modal__card--read" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="painting-modal__close"
              aria-label="关闭寄语"
              onClick={() => setSelectedWish(null)}
            >
              ×
            </button>
            <p className="wish-modal__badge">✦ 极光夜空里的许愿天灯 ✦</p>
            <p className="wish-modal__quote">“{selectedWish.text}”</p>
            <p className="painting-modal__hint">点击空白处或按 Esc 返回场景</p>
          </div>
        </div>
      )}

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
