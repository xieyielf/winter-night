export type MusicSourceMode = 'track' | 'musicbox'

export type SoundEngineSnapshot = {
  isPlaying: boolean
  sourceMode: MusicSourceMode
  trackName: string
  unlocked: boolean
}

const AUDIO_BASE = `${import.meta.env.BASE_URL}audio/`
const LOCAL_TRACK_CANDIDATES = [
  `${AUDIO_BASE}first-snow.mp3`,
  `${AUDIO_BASE}first-snow.m4a`,
  `${AUDIO_BASE}first-snow.ogg`,
  `${AUDIO_BASE}first-snow.wav`,
]

// C major pentatonic celesta scale across 2 luminous octaves (always consonant)
const PENTATONIC_HZ = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66,// D6
  1318.51,// E6
  1567.98,// G6
  1760.0, // A6
]

type MusicBoxNote = {
  melody?: number
  harmony?: number
  bass?: number
  accent?: number
}

// Gentle 6/8 winter night music-box waltz fallback (original snowy progression)
const WINTER_WALTZ_PATTERN: MusicBoxNote[] = [
  { melody: 783.99, bass: 261.63, accent: 0.9 }, // G5 / C4
  { harmony: 523.25 },                           // C5
  { melody: 659.25, harmony: 392.0 },            // E5 / G4
  { melody: 783.99, bass: 329.63, accent: 0.7 }, // G5 / E4
  { harmony: 523.25 },
  { melody: 880.0, harmony: 587.33 },            // A5 / D5

  { melody: 1046.5, bass: 220.0, accent: 0.95 }, // C6 / A3
  { harmony: 523.25 },
  { melody: 880.0, harmony: 440.0 },             // A5 / A4
  { melody: 783.99, bass: 261.63, accent: 0.65 },// G5 / C4
  { harmony: 523.25 },
  { melody: 659.25, harmony: 392.0 },            // E5 / G4

  { melody: 698.46, bass: 174.61, accent: 0.9 }, // F5 / F3
  { harmony: 440.0 },                            // A4
  { melody: 587.33, harmony: 349.23 },           // D5 / F4
  { melody: 659.25, bass: 261.63, accent: 0.7 }, // E5 / C4
  { harmony: 523.25 },
  { melody: 587.33, harmony: 392.0 },            // D5 / G4

  { melody: 523.25, bass: 196.0, accent: 0.88 }, // C5 / G3
  { harmony: 392.0 },
  { melody: 587.33, harmony: 493.88 },           // D5 / B4
  { melody: 659.25, bass: 196.0, accent: 0.68 }, // E5 / G3
  { harmony: 493.88 },
  { melody: 783.99, harmony: 587.33 },           // G5 / D5

  { melody: 1046.5, bass: 261.63, accent: 0.95 },// C6 / C4
  { harmony: 659.25 },
  { melody: 1174.66, harmony: 523.25 },          // D6 / C5
  { melody: 1318.51, bass: 220.0, accent: 0.85 },// E6 / A3
  { harmony: 659.25 },
  { melody: 1046.5, harmony: 523.25 },           // C6 / C5

  { melody: 880.0, bass: 174.61, accent: 0.85 }, // A5 / F3
  { harmony: 523.25 },
  { melody: 783.99, harmony: 440.0 },            // G5 / A4
  { melody: 659.25, bass: 196.0, accent: 0.72 }, // E5 / G3
  { harmony: 493.88 },
  { melody: 587.33, harmony: 392.0 },            // D5 / G4
]

/**
 * Unified Web Audio soundscape & FFT analyzer:
 * - Prefers local EXO "The First Snow (첫 눈)" audio from public/audio/first-snow.*
 *   or user drag-and-drop / file-picked audio, wired into AnalyserNode for live tree rhythm.
 * - Falls back seamlessly to a crystalline procedural celesta music box if no audio file exists.
 * - Synthesizes pentatonic tree harp chimes & delicate interaction SFX with zero external assets.
 */
class SoundEngine {
  private ctx: AudioContext | null = null
  private musicGain: GainNode | null = null
  private sfxGain: GainNode | null = null
  private delayIn: GainNode | null = null
  private analyser: AnalyserNode | null = null
  private freqData: Uint8Array | null = null

  private audioEl: HTMLAudioElement | null = null
  private mediaSource: MediaElementAudioSourceNode | null = null
  private objectUrl: string | null = null
  private currentAudioSrc: string | null = null
  private probePromise: Promise<string | null> | null = null
  private playSeq = 0

  private isPlaying = false
  private sourceMode: MusicSourceMode = 'musicbox'
  private trackName = '冬夜八音盒'
  private probedLocalTrack = false
  private localTrackUrl: string | null = null
  private customTrackLoaded = false

  private synthTimer: number | null = null
  private synthStep = 0
  private synthBassEnergy = 0
  private synthMidEnergy = 0
  private smoothedBass = 0
  private smoothedMid = 0
  private prevBass = 0
  private lastHarpAt = 0
  private unlocked = false

  private listeners = new Set<(snap: SoundEngineSnapshot) => void>()

  getSnapshot(): SoundEngineSnapshot {
    return {
      isPlaying: this.isPlaying,
      sourceMode: this.sourceMode,
      trackName: this.trackName,
      unlocked: this.unlocked,
    }
  }

  subscribe(fn: (snap: SoundEngineSnapshot) => void) {
    this.listeners.add(fn)
    fn(this.getSnapshot())
    return () => {
      this.listeners.delete(fn)
    }
  }

  private emitChange() {
    const snap = this.getSnapshot()
    this.listeners.forEach((fn) => fn(snap))
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtor) return null
      const ctx = new AudioCtor()
      this.ctx = ctx

      const master = ctx.createGain()
      master.gain.value = 0.85
      master.connect(ctx.destination)

      const music = ctx.createGain()
      music.gain.value = 0.62
      music.connect(master)
      this.musicGain = music

      const sfx = ctx.createGain()
      sfx.gain.value = 0.42
      sfx.connect(master)
      this.sfxGain = sfx

      // Subtle crystalline shimmer echo bus shared by music box & tree harp
      const delayIn = ctx.createGain()
      delayIn.gain.value = 0.28
      const delay = ctx.createDelay(1.0)
      delay.delayTime.value = 0.29
      const feedback = ctx.createGain()
      feedback.gain.value = 0.34
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 3400

      delayIn.connect(delay)
      delay.connect(filter)
      filter.connect(feedback)
      feedback.connect(delay)
      filter.connect(master)
      this.delayIn = delayIn

      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.82
      this.analyser = analyser
      this.freqData = new Uint8Array(analyser.frequencyBinCount)
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Browser will resume on next user gesture.
      })
    }
    if (this.ctx.state === 'running') {
      this.unlocked = true
    }
    return this.ctx
  }

  unlockFromGesture() {
    const ctx = this.ensureContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        this.unlocked = true
        this.emitChange()
      }).catch(() => {})
    } else if (!this.unlocked) {
      this.unlocked = true
      this.emitChange()
    }
  }

  preloadLocalTrack() {
    void this.probeLocalTrack()
  }

  private async probeLocalTrack(): Promise<string | null> {
    if (this.probedLocalTrack) return this.localTrackUrl
    if (this.probePromise) return this.probePromise

    this.probePromise = (async () => {
      let found: string | null = null
      for (const url of LOCAL_TRACK_CANDIDATES) {
        try {
          const res = await fetch(url, { method: 'HEAD' })
          if (!res.ok) continue
          const ct = (res.headers.get('content-type') || '').toLowerCase()
          // Vite dev server serves index.html (text/html) for missing assets in SPA mode
          if (ct.includes('text/html') || ct.includes('javascript') || ct.includes('json')) {
            continue
          }
          found = url
          break
        } catch {
          // Ignore network/missing asset probe failure.
        }
      }
      this.localTrackUrl = found
      this.probedLocalTrack = true
      this.probePromise = null
      return found
    })()

    return this.probePromise
  }

  private attachAudioElement(src: string) {
    const ctx = this.ensureContext()
    if (!ctx || !this.musicGain || !this.analyser) return null

    if (!this.audioEl) {
      const el = new Audio()
      el.crossOrigin = 'anonymous'
      el.loop = true
      el.preload = 'auto'
      this.audioEl = el

      const source = ctx.createMediaElementSource(el)
      source.connect(this.analyser)
      this.analyser.connect(this.musicGain)
      this.mediaSource = source
    }

    if (this.currentAudioSrc !== src) {
      this.currentAudioSrc = src
      this.audioEl.src = src
    }
    return this.audioEl
  }

  async loadLocalFile(file: File): Promise<boolean> {
    const seq = ++this.playSeq
    const ctx = this.ensureContext()
    if (!ctx) return false
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {})
    }
    if (seq !== this.playSeq) return false
    this.unlocked = true

    this.stopSynthLoop()
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl)
      this.objectUrl = null
    }

    const url = URL.createObjectURL(file)
    this.objectUrl = url
    const el = this.attachAudioElement(url)
    if (!el) return false

    this.customTrackLoaded = true
    this.sourceMode = 'track'
    this.trackName = file.name.replace(/\.[^.]+$/, '') || 'EXO · 初雪'

    try {
      await el.play()
      this.isPlaying = true
      this.emitChange()
      return true
    } catch {
      this.isPlaying = false
      this.emitChange()
      return false
    }
  }

  async toggleMusic(): Promise<void> {
    const ctx = this.ensureContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (!this.unlocked) {
          this.unlocked = true
          this.emitChange()
        }
      }).catch(() => {})
    } else {
      this.unlocked = true
    }

    if (this.isPlaying) {
      this.pauseMusic()
      return
    }

    const seq = ++this.playSeq

    // 1. Resume user-dropped / picked track if present
    if (this.customTrackLoaded && this.audioEl) {
      try {
        await this.audioEl.play()
        if (seq !== this.playSeq) {
          this.audioEl.pause()
          return
        }
        this.sourceMode = 'track'
        this.isPlaying = true
        this.emitChange()
        return
      } catch {
        if (seq !== this.playSeq) return
        // Fallback to music box below.
      }
    }

    // 2. Try standard public/audio/first-snow.* track (EXO The First Snow)
    const localUrl = this.probedLocalTrack ? this.localTrackUrl : await this.probeLocalTrack()
    if (seq !== this.playSeq) return
    if (localUrl) {
      const el = this.attachAudioElement(localUrl)
      if (el) {
        try {
          await el.play()
          if (seq !== this.playSeq) {
            el.pause()
            return
          }
          this.sourceMode = 'track'
          this.trackName = 'EXO · 初雪 (첫 눈)'
          this.isPlaying = true
          this.emitChange()
          return
        } catch {
          if (seq !== this.playSeq) return
          // Fall back gracefully to celesta music box.
        }
      }
    }

    // 3. Seamless procedural winter celesta music box fallback
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {})
    }
    if (seq !== this.playSeq) return
    this.unlocked = true
    this.sourceMode = 'musicbox'
    this.trackName = '冬夜八音盒'
    this.startSynthLoop()
    this.isPlaying = true
    this.emitChange()
  }

  pauseMusic() {
    this.playSeq += 1
    this.stopSynthLoop()
    if (this.audioEl) {
      this.audioEl.pause()
    }
    this.isPlaying = false
    this.emitChange()
  }

  private startSynthLoop() {
    this.stopSynthLoop()
    const playStep = () => {
      const step = WINTER_WALTZ_PATTERN[this.synthStep % WINTER_WALTZ_PATTERN.length]
      this.synthStep += 1
      if (step.bass) {
        this.playCelestaTone(step.bass, 0.14, 1.45, true)
        this.synthBassEnergy = Math.max(this.synthBassEnergy, step.accent ?? 0.72)
      }
      if (step.harmony) {
        this.playCelestaTone(step.harmony, 0.085, 1.15, true)
        this.synthMidEnergy = Math.max(this.synthMidEnergy, 0.45)
      }
      if (step.melody) {
        this.playCelestaTone(step.melody, 0.16, 1.55, true)
        this.synthMidEnergy = Math.max(this.synthMidEnergy, step.accent ?? 0.65)
      }
    }
    playStep()
    this.synthTimer = window.setInterval(playStep, 390)
  }

  private stopSynthLoop() {
    if (this.synthTimer !== null) {
      window.clearInterval(this.synthTimer)
      this.synthTimer = null
    }
  }

  private playCelestaTone(
    freq: number,
    volume: number,
    duration: number,
    toMusicBus = false,
    delayOffset = 0,
  ) {
    const ctx = this.ctx
    const targetBus = toMusicBus ? this.musicGain : this.sfxGain
    if (!ctx || !targetBus || ctx.state !== 'running') return

    const now = ctx.currentTime + delayOffset
    const osc1 = ctx.createOscillator()
    const osc2 = ctx.createOscillator()
    const env = ctx.createGain()

    osc1.type = 'sine'
    osc1.frequency.setValueAtTime(freq, now)
    // Gentle crystalline music-box overtone (2x harmonic slightly detuned)
    osc2.type = 'triangle'
    osc2.frequency.setValueAtTime(freq * 2.002, now)

    const overtoneGain = ctx.createGain()
    overtoneGain.gain.setValueAtTime(0.22, now)
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.45)

    env.gain.setValueAtTime(0.0001, now)
    env.gain.linearRampToValueAtTime(volume, now + 0.012)
    env.gain.exponentialRampToValueAtTime(0.0008, now + duration)

    osc1.connect(env)
    osc2.connect(overtoneGain)
    overtoneGain.connect(env)
    env.connect(targetBus)
    if (this.delayIn) {
      env.connect(this.delayIn)
    }

    osc1.start(now)
    osc2.start(now)
    osc1.stop(now + duration + 0.04)
    osc2.stop(now + duration + 0.04)
  }

  playTreeHarp(heightRatio: number) {
    if (!this.unlocked || !this.ctx || this.ctx.state !== 'running') return
    const nowMs = performance.now()
    if (nowMs - this.lastHarpAt < 88) return
    this.lastHarpAt = nowMs

    const clamped = Math.max(0, Math.min(1, heightRatio))
    const idx = Math.min(
      PENTATONIC_HZ.length - 1,
      Math.floor(clamped * PENTATONIC_HZ.length),
    )
    this.playCelestaTone(PENTATONIC_HZ[idx], 0.13, 1.15, false)
  }

  playTreePulse(heightRatio: number) {
    const ctx = this.ensureContext()
    if (!ctx || ctx.state !== 'running') return
    const baseIdx = Math.min(PENTATONIC_HZ.length - 3, Math.floor(Math.max(0, Math.min(1, heightRatio)) * 6))
    this.playCelestaTone(PENTATONIC_HZ[baseIdx], 0.16, 1.2, false, 0)
    this.playCelestaTone(PENTATONIC_HZ[baseIdx + 1], 0.13, 1.25, false, 0.055)
    this.playCelestaTone(PENTATONIC_HZ[baseIdx + 2], 0.14, 1.4, false, 0.11)
  }

  playHeartChime() {
    const ctx = this.ensureContext()
    if (!ctx || ctx.state !== 'running') return
    const chord = [523.25, 659.25, 783.99, 987.77, 1174.66]
    chord.forEach((hz, idx) => {
      this.playCelestaTone(hz, 0.14 - idx * 0.012, 1.65, false, idx * 0.055)
    })
  }

  playFireworkBurst(isHeart = false) {
    const ctx = this.ensureContext()
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return
    const now = ctx.currentTime

    // Soft muffled distant launch/burst thump
    const sub = ctx.createOscillator()
    const subGain = ctx.createGain()
    sub.type = 'sine'
    sub.frequency.setValueAtTime(125, now)
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.24)
    subGain.gain.setValueAtTime(0.001, now)
    subGain.gain.linearRampToValueAtTime(0.24, now + 0.015)
    subGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34)
    sub.connect(subGain)
    subGain.connect(this.sfxGain)
    sub.start(now)
    sub.stop(now + 0.36)

    // Sparkling high shimmer stars
    const notes = isHeart
      ? [1046.5, 1318.51, 1567.98, 2093.0]
      : [1174.66, 1567.98, 1760.0]
    notes.forEach((hz, i) => {
      this.playCelestaTone(hz, 0.075, 0.9, false, 0.04 + i * 0.045)
    })
  }

  playMeteorSweep() {
    const ctx = this.ensureContext()
    if (!ctx || ctx.state !== 'running') return
    const cascade = [1760.0, 1567.98, 1318.51, 1046.5, 880.0]
    cascade.forEach((hz, i) => {
      this.playCelestaTone(hz, 0.095, 1.05, false, i * 0.045)
    })
  }

  playLanternRelease() {
    const ctx = this.ensureContext()
    if (!ctx || ctx.state !== 'running') return
    const rise = [392.0, 493.88, 587.33, 783.99, 1046.5]
    rise.forEach((hz, i) => {
      this.playCelestaTone(hz, 0.12, 1.5, false, i * 0.07)
    })
  }

  playOrnamentHang(removed = false) {
    const ctx = this.ensureContext()
    if (!ctx || ctx.state !== 'running') return
    if (removed) {
      this.playCelestaTone(880.0, 0.11, 0.6, false, 0)
      this.playCelestaTone(659.25, 0.09, 0.7, false, 0.05)
    } else {
      this.playCelestaTone(1046.5, 0.14, 0.9, false, 0)
      this.playCelestaTone(1567.98, 0.12, 1.15, false, 0.045)
    }
  }

  playScatterWhoosh(scattering: boolean) {
    const ctx = this.ensureContext()
    if (!ctx || ctx.state !== 'running') return
    const notes = scattering
      ? [523.25, 659.25, 783.99, 1046.5]
      : [1046.5, 783.99, 659.25, 523.25]
    notes.forEach((hz, i) => {
      this.playCelestaTone(hz, 0.09, 1.1, false, i * 0.05)
    })
  }

  sampleEnergy(dt: number): { bass: number; mid: number; beat: number } {
    let targetBass = 0
    let targetMid = 0

    if (this.isPlaying && this.sourceMode === 'track' && this.analyser && this.freqData) {
      this.analyser.getByteFrequencyData(this.freqData)
      let bassSum = 0
      for (let i = 1; i <= 6; i += 1) bassSum += this.freqData[i]
      let midSum = 0
      for (let i = 7; i <= 28; i += 1) midSum += this.freqData[i]

      targetBass = Math.min(1, (bassSum / (6 * 255)) * 1.45)
      targetMid = Math.min(1, (midSum / (22 * 255)) * 1.65)
    } else if (this.isPlaying && this.sourceMode === 'musicbox') {
      this.synthBassEnergy *= Math.exp(-dt * 2.8)
      this.synthMidEnergy *= Math.exp(-dt * 3.1)
      targetBass = this.synthBassEnergy
      targetMid = this.synthMidEnergy
    } else {
      this.synthBassEnergy *= Math.exp(-dt * 4.5)
      this.synthMidEnergy *= Math.exp(-dt * 4.5)
    }

    const rate = Math.min(1, dt * 11)
    this.smoothedBass += (targetBass - this.smoothedBass) * rate
    this.smoothedMid += (targetMid - this.smoothedMid) * rate

    const onset = Math.max(0, this.smoothedBass - this.prevBass) * 3.2
    this.prevBass = this.smoothedBass
    const beat = Math.min(1, this.smoothedBass * 0.65 + this.smoothedMid * 0.35 + onset)

    return {
      bass: this.smoothedBass,
      mid: this.smoothedMid,
      beat,
    }
  }

  dispose() {
    this.stopSynthLoop()
    if (this.audioEl) {
      this.audioEl.pause()
      this.audioEl.src = ''
      this.audioEl = null
      this.currentAudioSrc = null
    }
    if (this.mediaSource) {
      this.mediaSource.disconnect()
      this.mediaSource = null
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl)
      this.objectUrl = null
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {})
      this.ctx = null
    }
  }
}

export const soundEngine = new SoundEngine()
