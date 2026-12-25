// GuestBoxes.jsx
// Reusable live-stream guest boxes (9 layouts) + the layout picker.
// No Supabase and no Agora in here: you give it the video of each person, it draws the boxes.
// Needs only React 17+.
//
// ---------------------------------------------------------------------------
// HOW TO USE (example)
//
//   import { useState } from 'react'
//   import { GuestBoxes, LayoutPicker } from './GuestBoxes.jsx'
//
//   function MyLive() {
//     const [layout, setLayout] = useState('float')
//     const [pick, setPick] = useState(false)
//
//     return (
//       <div style={{ position: 'fixed', inset: 0, background: '#07101f' }}>
//         <div style={{ position: 'absolute', inset: '90px 0 120px 0' }}>   // the video area
//           <GuestBoxes
//             layout={layout}
//             host={{ node: <video ... /> }}                  // anything React can draw
//             guests={[ { id: 'u1', name: 'Mary', node: <video ... /> }, ... ]}  // in seat order, max 9
//             onEmptyTap={(seat) => console.log('empty box', seat)}   // seat = 1, 2, 3 ...
//             onGuestTap={(guest) => console.log('guest', guest)}
//             onHostTap={() => console.log('host')}
//           />
//         </div>
//         <button onClick={() => setPick(true)}>Layout</button>
//         {pick && <LayoutPicker layout={layout} onPick={(id) => { setLayout(id); setPick(false) }} onClose={() => setPick(false)} guestCount={guests.length} />}
//       </div>
//     )
//   }
//
// To make every viewer see the same layout, save `layout` somewhere shared
// (a database column) and read it back every few seconds on the viewers' side.
//
// If a guest is on a seat number the layout does not have, they are moved to the
// first free box. If there are no free boxes, they are hidden (still heard).
// ---------------------------------------------------------------------------

// Where each box goes, in percent of the video area.
// Box 0 is always the host. Boxes 1.. are the guest seats.
export function rects(layout) {
  const B = (l, t, w, h) => ({ l, t, w, h })
  const out = []
  if (layout === 'full') {
    out.push(B(0, 0, 100, 100))
  } else if (layout === 'panel') {
    out.push(B(0, 0, 70, 100))
    for (let i = 0; i < 3; i++) out.push(B(70, i * (100 / 3), 30, 100 / 3))
  } else if (layout === 'side') {
    out.push(B(0, 0, 50, 34), B(50, 0, 50, 34))
    for (let i = 0; i < 8; i++) out.push(B((i % 4) * 25, 34 + Math.floor(i / 4) * 33, 25, 33))
  } else if (layout === 'spot') {
    out.push(B(0, 0, 100, 34))
    for (let i = 0; i < 8; i++) out.push(B((i % 4) * 25, 34 + Math.floor(i / 4) * 33, 25, 33))
  } else if (layout === 'round1' || layout === 'round2') {
    const side = layout === 'round1' ? 22 : 30
    out.push(B(side, 0, 100 - side * 2, 100))
    for (let i = 0; i < 4; i++) out.push(B(0, i * 25, side, 25), B(100 - side, i * 25, side, 25))
  } else if (layout === 'fluid') {
    out.push(B(0, 0, 60, 100), B(60, 0, 40, 50), B(60, 50, 40, 50))
  } else if (layout === 'grid') {
    for (let i = 0; i < 9; i++) out.push(B((i % 3) * (100 / 3), Math.floor(i / 3) * (100 / 3), 100 / 3, 100 / 3))
  } else {
    // 'float' (default): host full screen, two small boxes bottom right
    out.push(B(0, 0, 100, 100), B(72, 62, 26, 17), B(72, 81, 26, 17))
  }
  return out
}

export const LAYOUTS = [
  ['panel', 'Fixed Panel'], ['side', 'Side by Side'], ['spot', 'Spotlight'], ['round1', 'Roundtable I'],
  ['round2', 'Roundtable II'], ['full', 'Full Screen'], ['float', 'Floating'], ['fluid', 'Fluid Grid'], ['grid', 'Fixed Grid'],
]

// How many guest boxes a layout has.
export const seatCount = (layout) => rects(layout).length - 1

// Draws the boxes. Put it inside a parent that has a size and position: relative/absolute.
// guests: [{ id, name, node, seat? }]  (seat is optional: 1..9; without it they fill in order)
export function GuestBoxes({ layout = 'float', host, guests = [], onEmptyTap, onGuestTap, onHostTap, highlightId, hideEmpty = false }) {
  const R = rects(layout)
  const cap = R.length - 1
  const slots = new Array(cap).fill(null)
  const sorted = guests.slice().sort((a, b) => (a.seat || 99) - (b.seat || 99))
  sorted.forEach((g) => { if (g.seat && g.seat <= cap && !slots[g.seat - 1]) slots[g.seat - 1] = g })
  sorted.forEach((g) => { if (!slots.includes(g)) { const k = slots.indexOf(null); if (k >= 0) slots[k] = g } })

  const cells = [{ key: 'host', host: true, node: host && host.node }]
  slots.forEach((g, k) => cells.push(g ? { key: 'g' + g.id, g, seat: k + 1, node: g.node } : { key: 'seat' + k, empty: true, seat: k + 1 }))
  const single = R.length === 1

  return (
    <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
      {cells.map((c, i) => {
        const p = R[i]
        if (!p) return null
        if (c.empty && hideEmpty) return null
        const tap = () => {
          if (c.host) onHostTap && onHostTap()
          else if (c.empty) onEmptyTap && onEmptyTap(c.seat)
          else onGuestTap && onGuestTap(c.g)
        }
        return (
          <div key={c.key} onClick={tap} style={{ position: 'absolute', left: p.l + '%', top: p.t + '%', width: p.w + '%', height: p.h + '%', zIndex: i ? 2 : 1 }}>
            <div style={{
              position: 'absolute', inset: single ? 0 : 2, overflow: 'hidden',
              background: c.empty ? 'rgba(255,255,255,.06)' : '#111', borderRadius: single ? 0 : 8,
              border: c.empty ? '1px dashed rgba(255,255,255,.35)' : (highlightId && c.g && c.g.id === highlightId ? '2px solid #ffd54a' : 'none'),
            }}>
              {c.empty ? (
                <div style={{ height: '100%', display: 'grid', placeItems: 'center', alignContent: 'center', color: 'rgba(255,255,255,.6)' }}>
                  <span style={{ fontSize: '1.6rem', lineHeight: 1 }}>+</span>
                  <span style={{ fontSize: '.7rem' }}>{c.seat}</span>
                </div>
              ) : (
                <div style={{ width: '100%', height: '100%' }}>{c.node || <div style={{ height: '100%', display: 'grid', placeItems: 'center', fontSize: '1.8rem' }}>{c.host ? '\u{1F534}' : '\u{1F464}'}</div>}</div>
              )}
              {c.g && c.g.name && (
                <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '.15rem .35rem', background: 'rgba(0,0,0,.55)', color: '#fff', fontSize: '.7rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.g.name}</span>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// The "Layout" menu: 9 small pictures, tap one to choose.
export function LayoutPicker({ layout, onPick, onClose, guestCount, onGuestsTap }) {
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', background: '#1c1c20', color: '#fff', borderRadius: '22px 22px 0 0', padding: '1rem', display: 'grid', gap: '.8rem' }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <b style={{ flex: 1, textAlign: 'center', fontSize: '1.2rem' }}>Layout</b>
          <button type="button" onClick={onClose} style={{ border: '1px solid rgba(255,255,255,.4)', background: 'rgba(255,255,255,.12)', color: '#fff', borderRadius: 999, padding: '.4rem .9rem', cursor: 'pointer' }}>{'\u00D7'}</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '.7rem' }}>
          {LAYOUTS.map(([id, name]) => (
            <button key={id} type="button" onClick={() => onPick(id)} style={{ border: 0, background: 'transparent', color: '#fff', cursor: 'pointer', display: 'grid', gap: 6, justifyItems: 'center', font: '500 .78rem system-ui,sans-serif' }}>
              <span style={{ position: 'relative', width: 66, height: 86, borderRadius: 14, background: '#2a2a30', border: layout === id ? '2px solid #fff' : '2px solid transparent', display: 'block' }}>
                <span style={{ position: 'absolute', inset: 8, display: 'block' }}>
                  {rects(id).map((p, i) => (
                    <span key={i} style={{ position: 'absolute', left: p.l + '%', top: p.t + '%', width: p.w + '%', height: p.h + '%', boxSizing: 'border-box', border: '1.5px solid #2a2a30', borderRadius: 4, background: i === 0 ? '#5a5a64' : '#4a4a54' }} />
                  ))}
                </span>
              </span>
              {layout === id && typeof guestCount === 'number'
                ? <span onClick={(e) => { if (onGuestsTap) { e.stopPropagation(); onGuestsTap() } }} style={{ background: '#2a2a30', borderRadius: 999, padding: '.2rem .7rem', fontSize: '.85rem' }}>{'\u{1F465}'} {guestCount} {'\u203A'}</span>
                : name}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export default GuestBoxes
