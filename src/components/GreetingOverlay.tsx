import { useEffect, useState, type CSSProperties } from 'react'
import { TIMELINE } from '../timeline'

const BLESSING_LINES = [
  '圣诞快乐！',
  '从你画的那棵树开始，',
  '到这场为你下的雪，',
  '再过十八天就满一年啦，',
  '往后还有好多个冬天。',
]

/**
 * Right-side floating 2D calligraphic blessing overlay matching docs/reference/tree.mp4:
 * - Single-line script "Merry Christmas" writes in smoothly from left to right.
 * - "TO: 小悦宝宝" fades in directly beneath.
 * - Five left-aligned Chinese blessing lines fade in softly top-to-bottom.
 * Pointer events are disabled so sky fireworks and OrbitControls remain unobstructed.
 */
export default function GreetingOverlay({ reducedMotion }: { reducedMotion: boolean }) {
  const [visible, setVisible] = useState(reducedMotion)

  useEffect(() => {
    if (reducedMotion) {
      setVisible(true)
      return
    }
    setVisible(false)
    const timer = window.setTimeout(
      () => setVisible(true),
      Math.round(TIMELINE.heroRevealStart * 1000),
    )
    return () => window.clearTimeout(timer)
  }, [reducedMotion])

  const cls = [
    'greeting-overlay',
    visible ? 'greeting-overlay--visible' : '',
    reducedMotion ? 'greeting-overlay--still' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <aside className={cls} aria-label="Merry Christmas, TO: 小悦宝宝">
      <h1 className="greeting-overlay__title">Merry Christmas</h1>
      <p className="greeting-overlay__to">
        <span className="greeting-overlay__to-prefix">TO:</span>
        <span className="greeting-overlay__to-name">小悦宝宝</span>
      </p>
      <div className="greeting-overlay__body">
        {BLESSING_LINES.map((line, idx) => (
          <p
            key={line}
            className="greeting-overlay__line"
            style={{ '--line-index': idx } as CSSProperties}
          >
            {line}
          </p>
        ))}
      </div>
    </aside>
  )
}
