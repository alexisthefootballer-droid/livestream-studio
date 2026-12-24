import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import InstallPrompt from './InstallPrompt.jsx'
import { Recommend, Moments, MeStats, HiList, logVisit } from './Social.jsx'
import { WalletCard, GiftButton } from './Wallet.jsx'
import { LiveRooms, IncomingCalls } from './Live2.jsx'
import ChatBar, { MsgBody } from './ChatBar.jsx'

const box = { border: '1px solid var(--line)', borderRadius: 20, background: 'var(--surface)', padding: '1.2rem' }
const input = { width: '100%', font: '500 1rem var(--body)', padding: '.8rem 1rem', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }
const PAY = 'https://www.paypal.com/webapps/billing/plans/subscribe?plan_id=P-6PG02937G4670302UNLO3U5A'
const WA = 'https://wa.me/971525278746?text=' + encodeURIComponent('Hello, I paid the Matches membership and created my profile. My name on the profile is: ')
const lbl = { display: 'block', fontWeight: 600, margin: '.2rem 0 .35rem' }

// Shrinks a phone photo to about 800px so it uploads fast.
function shrink(file) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const max = 800
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k)
      c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('photo'))), 'image/jpeg', 0.85)
    }
    img.onerror = () => reject(new Error('photo'))
    img.src = url
  })
}

const REASONS = ['Fake or stolen photo', 'Rude or inappropriate', 'Asking for money', 'Scam or spam', 'Under 18', 'Other']

const FLAGS = [
  [/https?:\/\/|www\.|\.com\b|\.net\b|\.org\b/i, 'contains a link'],
  [/\+?\d[\d\s-]{7,}\d/, 'contains a phone number'],
  [/[\w.+-]+@[\w-]+\.\w+/, 'contains an email'],
  [/whatsapp|telegram|snapchat|instagram|\binsta\b|wechat/i, 'asks to chat elsewhere'],
  [/send money|western union|bitcoin|crypto|investment|gift card|\bloan\b|cashapp|forex/i, 'money or crypto words'],
  [/\bsex\b|\bnudes?\b|escort|hook ?up|one night|onlyfans|\bporn/i, 'adult words'],
]
function flagsFor(m) {
  const t = [m.display_name, m.about, m.looking_for, ...Object.values(m.details || {})].filter(Boolean).join(' ')
  return FLAGS.filter(([re]) => re.test(t)).map(([, label]) => label)
}

// Optional profile details (all optional, shown on the profile)
const OPT = {
  education: ['High school', 'Diploma', "Bachelor's degree", "Master's degree", 'Doctorate', 'Other'],
  status: ['Single', 'Divorced', 'Widowed', 'Separated'],
  here_for: ['A serious relationship', 'Marriage', 'Friendship first', 'Not sure yet'],
  children: ['No children', 'Have children', 'Want children someday', "Don't want children"],
  smoker: ['Non-smoker', 'Social smoker', 'Smoker'],
  drinking: ['Never', 'Sometimes', 'Often'],
  exercise: ['Never', 'Sometimes', 'Often', 'Every day'],
}
const DETAILS = [
  { k: 'education', label: 'Education level', options: OPT.education },
  { k: 'profession', label: 'Profession', max: 60 },
  { k: 'status', label: 'Relationship status', options: OPT.status },
  { k: 'here_for', label: 'I am here for', options: OPT.here_for },
  { k: 'height', label: 'Height (cm)', max: 3, num: true },
  { k: 'religion', label: 'Religion', max: 40 },
  { k: 'nationality', label: 'Nationality', max: 40 },
  { k: 'languages', label: 'Languages I speak', max: 100, hint: 'English, Arabic' },
  { k: 'children', label: 'Children', options: OPT.children },
  { k: 'smoker', label: 'Smoking', options: OPT.smoker },
  { k: 'drinking', label: 'Drinking', options: OPT.drinking },
  { k: 'exercise', label: 'Exercise', options: OPT.exercise },
]
function detailRows(d) {
  d = d || {}
  return DETAILS.filter((f) => d[f.k]).map((f) => [f.label, f.k === 'height' ? d[f.k] + ' cm' : d[f.k]])
}
function allPhotos(p) {
  return [p.photo_url, ...(p.photos || [])].filter(Boolean)
}

// Photo viewer: arrows + dots to flip through a member's photos
function PhotoStrip({ p, ratio = '3/4', fill = false, dotsTop = 10, children }) {
  const list = allPhotos(p)
  const [i, setI] = useState(0)
  const n = list.length
  const arrow = { position: 'absolute', top: '45%', width: 38, height: 38, borderRadius: '50%', border: 0, background: 'rgba(0,0,0,.45)', color: '#fff', font: '700 1.3rem var(--body)', cursor: 'pointer' }
  return (
    <div style={{ position: 'relative', overflow: 'hidden', background: 'var(--bg)', height: fill ? '100%' : undefined }}>
      {n > 0 && <img src={list[Math.min(i, n - 1)]} alt={p.display_name} style={fill ? { width: '100%', height: '100%', objectFit: 'cover', display: 'block' } : { width: '100%', aspectRatio: ratio, objectFit: 'cover', display: 'block' }} />}
      {n > 1 && (
        <>
          <button type="button" aria-label="Previous photo" onClick={() => setI((i + n - 1) % n)} style={{ ...arrow, left: 8 }}>‹</button>
          <button type="button" aria-label="Next photo" onClick={() => setI((i + 1) % n)} style={{ ...arrow, right: 8 }}>›</button>
          <div style={{ position: 'absolute', top: dotsTop, left: 0, right: 0, display: 'flex', gap: 5, justifyContent: 'center', pointerEvents: 'none' }}>
            {list.map((_, k) => <span key={k} style={{ width: 22, height: 4, borderRadius: 2, background: k === i ? '#fff' : 'rgba(255,255,255,.4)' }} />)}
          </div>
        </>
      )}
      {children}
    </div>
  )
}

// Hobbies as chips + the other details as a list
function Details({ p }) {
  const rows = detailRows(p.details)
  const hobbies = String((p.details || {}).hobbies || '').split(',').map((x) => x.trim()).filter(Boolean)
  const prompt = (p.details || {}).prompt
  if (!rows.length && !hobbies.length && !prompt) return null
  return (
    <div style={{ display: 'grid', gap: '.6rem' }}>
      {prompt && <p style={{ margin: 0 }}><b>A perfect weekend for me:</b> {prompt}</p>}
      {hobbies.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem' }}>
          {hobbies.map((h) => <span key={h} style={{ border: '1px solid var(--line)', borderRadius: 999, padding: '.25rem .7rem', fontSize: '.9rem' }}>{h}</span>)}
        </div>
      )}
      {rows.map(([a, b]) => (
        <div key={a} style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', borderTop: '1px solid var(--line)', paddingTop: '.4rem' }}>
          <span style={{ color: 'var(--muted)' }}>{a}</span><span style={{ textAlign: 'right' }}>{b}</span>
        </div>
      ))}
    </div>
  )
}

function Card({ p, sent, onRequest, busy, onReport }) {
  const [rep, setRep] = useState(false)
  const [reason, setReason] = useState(REASONS[0])
  const [done, setDone] = useState(false)
  async function send() {
    const ok = await onReport(p, reason)
    if (ok) { setDone(true); setRep(false) }
  }
  return (
    <article style={{ ...box, display: 'grid', gap: '.6rem' }}>
      <div style={{ borderRadius: 16, overflow: 'hidden' }}><PhotoStrip p={p} ratio="4/5" /></div>
      <h3>{p.display_name}, {p.age}</h3>
      <p style={{ color: 'var(--muted)' }}>{[p.city, p.country].filter(Boolean).join(', ')}</p>
      {p.about && <p>{p.about}</p>}
      {p.looking_for && <p style={{ color: 'var(--muted)' }}><b style={{ color: 'var(--fg)' }}>Looking for:</b> {p.looking_for}</p>}
      <Details p={p} />
      {onRequest && (
        <button className="btn" type="button" disabled={sent || busy} onClick={() => onRequest(p)}>
          {sent ? 'Introduction requested' : 'Request an introduction'}
        </button>
      )}
      {onReport && !done && !rep && (
        <button type="button" onClick={() => setRep(true)} style={{ background: 'none', border: 0, color: 'var(--muted)', textDecoration: 'underline', font: 'inherit', cursor: 'pointer', justifySelf: 'center' }}>Report this profile</button>
      )}
      {rep && (
        <div style={{ display: 'grid', gap: '.5rem' }}>
          <select value={reason} onChange={(e) => setReason(e.target.value)} style={input}>
            {REASONS.map((r) => <option key={r}>{r}</option>)}
          </select>
          <div style={{ display: 'flex', gap: '.5rem' }}>
            <button className="btn" type="button" onClick={send}>Send report</button>
            <button className="btn ghost" type="button" onClick={() => setRep(false)}>Cancel</button>
          </div>
        </div>
      )}
      {done && <p style={{ color: 'var(--ok)', textAlign: 'center' }}>Thank you. We will look at this profile.</p>}
    </article>
  )
}

const WA_PREMIUM = 'https://wa.me/971525278746?text=' + encodeURIComponent('Hello, I paid the Premium membership. My name on the profile is: ')
const fmtTime = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function ReportLink({ p, onReport, onBlock }) {
  const [rep, setRep] = useState(false)
  const [reason, setReason] = useState(REASONS[0])
  const [done, setDone] = useState(false)
  if (done) return <p style={{ color: 'var(--ok)', textAlign: 'center' }}>Thank you. We will look at this profile.</p>
  if (!rep) {
    const lk = { background: 'none', border: 0, color: 'var(--muted)', textDecoration: 'underline', font: 'inherit', cursor: 'pointer' }
    return (
      <div style={{ display: 'flex', gap: '1.5rem', justifyContent: 'center' }}>
        <button type="button" onClick={() => setRep(true)} style={lk}>Report this profile</button>
        {onBlock && <button type="button" onClick={() => { if (window.confirm('Block ' + p.display_name + '? You will not see each other or chat again.')) onBlock(p) }} style={lk}>Block</button>}
      </div>
    )
  }
  return (
    <div style={{ display: 'grid', gap: '.5rem' }}>
      <select value={reason} onChange={(e) => setReason(e.target.value)} style={input}>
        {REASONS.map((r) => <option key={r}>{r}</option>)}
      </select>
      <div style={{ display: 'flex', gap: '.5rem' }}>
        <button className="btn" type="button" onClick={async () => { if (await onReport(p, reason)) setDone(true) }}>Send report</button>
        <button className="btn ghost" type="button" onClick={() => setRep(false)}>Cancel</button>
      </div>
    </div>
  )
}

function UpgradeBox({ title }) {
  return (
    <div style={{ border: '1px solid var(--accent)', borderRadius: 16, padding: '1rem', display: 'grid', gap: '.6rem' }}>
      <b>{title}</b>
      <p style={{ color: 'var(--muted)' }}>
        Go Premium for $30 per month and message your matches as much as you like. You can cancel any time. After you pay, message us on WhatsApp with your profile name and we switch Premium on within one working day.
      </p>
      <a className="btn" href={PAY} target="_blank" rel="noopener noreferrer">Go Premium with PayPal</a>
      <a className="btn ghost" href={WA_PREMIUM} target="_blank" rel="noopener noreferrer">I paid, message on WhatsApp</a>
    </div>
  )
}

function Tile({ p, onClick, badge }) {
  return (
    <button type="button" onClick={onClick} style={{ position: 'relative', padding: 0, border: '1px solid var(--line)', borderRadius: 16, overflow: 'hidden', background: 'var(--surface)', cursor: 'pointer', aspectRatio: '3/4', color: '#fff', textAlign: 'left' }}>
      {p.photo_url && <img src={p.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
      {badge && <span style={{ position: 'absolute', top: 8, left: 8, background: '#5aa0ff', color: '#fff', fontWeight: 700, fontSize: '.75rem', padding: '.2rem .5rem', borderRadius: 999 }}>{badge}</span>}
      <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '1.6rem .6rem .5rem', background: 'linear-gradient(transparent, rgba(0,0,0,.8))', fontWeight: 700 }}>
        {p.display_name}, {p.age}{p.verified ? ' ✓' : ''}
        <span style={{ display: 'block', fontWeight: 400, fontSize: '.8rem', opacity: 0.85 }}>{[p.city, p.country].filter(Boolean).join(', ')}</span>
      </span>
    </button>
  )
}

// "New message" tracking: remembers on this phone when each chat was last opened
const seenKey = (uid) => 'atf_seen_' + uid
function readSeen(uid) { try { return JSON.parse(localStorage.getItem(seenKey(uid)) || '{}') } catch (e) { return {} } }
function writeSeen(uid, o) { try { localStorage.setItem(seenKey(uid), JSON.stringify(o)) } catch (e) { /* ignore */ } }
function markSeen(uid, other, ts) {
  const seen = readSeen(uid)
  if (!seen[other] || new Date(ts) > new Date(seen[other])) { seen[other] = ts; writeSeen(uid, seen) }
}
// "New likes" tracking: remembers how many likes you had when you last opened the bell or Likes
function readLikesSeen(uid) { const s = readSeen(uid); return typeof s.likes_count === 'number' ? s.likes_count : null }
function writeLikesSeen(uid, n) { const s = readSeen(uid); s.likes_count = n; writeSeen(uid, s) }
async function unreadSenders(uid) {
  const { data, error } = await supabase.from('messages').select('from_user, created_at').eq('to_user', uid).order('created_at', { ascending: false }).limit(100)
  if (error) return null
  const seen = readSeen(uid)
  if (!seen.init) { seen.init = data && data[0] ? data[0].created_at : new Date().toISOString(); writeSeen(uid, seen) }
  const done = {}
  const out = []
  for (const m of data || []) {
    if (done[m.from_user]) continue
    done[m.from_user] = true
    if (new Date(m.created_at) > new Date(seen[m.from_user] || seen.init)) out.push(m.from_user)
  }
  return out
}


const TIKTOK = 'https://www.tiktok.com/@alexisthefootballer2.0'
const AMAZON = 'https://www.amazon.com/s?k=best+relationship+books&tag=alexisthefoot-20'
const WA_ADS = 'https://wa.me/971525278746?text=' + encodeURIComponent('Hello Alexis, I would like to advertise my business on AlexisTheFootballer. Please send me the prices.')
const AMAZON_GIFTS = 'https://www.amazon.com/s?k=date+night+gifts+for+couples&tag=alexisthefoot-20'
const AMAZON_WEDDING = 'https://www.amazon.com/s?k=wedding+gifts+and+decorations&tag=alexisthefoot-20'

// Rotating banner that promotes the owner's own services. Premium members do not see it.
function Promo({ onBook, onPremium }) {
  const items = [
    { icon: '\u{1F451}', title: 'Go Premium for $30 a month', text: 'Unlimited messages and see who likes you.', go: onPremium },
    { icon: '\u{1F48D}', title: 'Book a private coaching session', text: 'One-on-one relationship coaching with Alexis.', go: onBook },
    { icon: '\u{1F3AC}', title: 'Watch my live matchmaking on TikTok', text: 'Follow @alexisthefootballer2.0 for live shows.', href: TIKTOK },
    { icon: '\u{1F4D6}', title: 'Best relationship books on Amazon', text: 'Top picks for couples and singles. As an Amazon Associate I earn from qualifying purchases.', href: AMAZON },
    { icon: '\u{1F381}', title: 'Date-night gifts on Amazon', text: 'Gift ideas for your next date. As an Amazon Associate I earn from qualifying purchases.', href: AMAZON_GIFTS },
    { icon: '\u{1F490}', title: 'Wedding items on Amazon', text: 'Decorations and gifts for your big day. As an Amazon Associate I earn from qualifying purchases.', href: AMAZON_WEDDING },
    { icon: '\u{1F4E2}', title: 'Advertise your business here', text: 'Reach our members. Tap to ask Alexis about ad prices on WhatsApp.', href: WA_ADS },
  ]
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % items.length), 6000)
    return () => clearInterval(t)
  }, [])
  const it = items[i]
  const body = (
    <>
      <span aria-hidden="true" style={{ fontSize: '1.8rem', lineHeight: 1 }}>{it.icon}</span>
      <span style={{ display: 'grid', gap: 2, textAlign: 'left' }}>
        <b style={{ fontSize: '1rem' }}>{it.title}</b>
        <span style={{ color: 'var(--muted)', fontSize: '.88rem' }}>{it.text}</span>
      </span>
    </>
  )
  const st = { display: 'flex', gap: '.8rem', alignItems: 'center', width: '100%', padding: '.8rem 1rem', border: '1px solid #d9ae45', borderRadius: 16, background: 'var(--surface)', color: 'var(--fg)', cursor: 'pointer', textDecoration: 'none', font: 'inherit' }
  return (
    <div style={{ display: 'grid', gap: '.4rem' }}>
      {it.href
        ? <a href={it.href} target="_blank" rel="noopener noreferrer sponsored" style={st}>{body}</a>
        : <button type="button" onClick={it.go} style={st}>{body}</button>}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 6 }} aria-hidden="true">
        {items.map((_, k) => <span key={k} style={{ width: k === i ? 18 : 6, height: 6, borderRadius: 3, background: k === i ? '#d9ae45' : 'var(--line)' }} />)}
      </div>
    </div>
  )
}

const NAVI = {
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  flame: 'M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3 0-6 1-9z',
  heart: 'M12 21s-7-4.4-9.3-9A5.2 5.2 0 0 1 12 6a5.2 5.2 0 0 1 9.3 6c-2.3 4.6-9.3 9-9.3 9z',
  chat: 'M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.5A8 8 0 1 1 21 12z',
  cal: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 9h16M9 2v4M15 2v4',
}

function Silhouette() {
  return (
    <svg viewBox="0 0 100 130" width="100%" height="100%" aria-hidden="true" style={{ display: 'block' }}>
      <defs>
        <linearGradient id="atfsil" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1b2a52" />
          <stop offset="1" stopColor="#0f1a38" />
        </linearGradient>
      </defs>
      <rect width="100" height="130" fill="url(#atfsil)" />
      <circle cx="50" cy="48" r="17" fill="#d9ae45" opacity=".35" />
      <ellipse cx="50" cy="104" rx="30" ry="26" fill="#d9ae45" opacity=".35" />
    </svg>
  )
}

// What a visitor sees when the site opens and they are not logged in.
function GuestShell({ rows, onJoin, onHome, onBook }) {
  const navItem = (label, icon, go, on) => (
    <button type="button" onClick={go} style={{ flex: 1, border: 0, background: 'none', color: on ? 'var(--accent)' : 'var(--muted)', font: '700 .8rem var(--body)', cursor: 'pointer', display: 'grid', placeItems: 'center', gap: 2, padding: '.5rem 0' }}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={NAVI[icon]} /></svg>
      {label}
    </button>
  )
  const list = rows || []
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'var(--bg)', color: 'var(--fg)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '.55rem .9rem', borderBottom: '1px solid var(--line)', background: 'var(--surface)' }}>
        <b style={{ font: '700 1.05rem var(--display)', display: 'flex', gap: '.45rem', alignItems: 'center' }}><span aria-hidden="true">{'\u{1F48D}'}</span>AlexisTheFootballer</b>
        <div style={{ display: 'flex', gap: '.5rem' }}>
          <button className="btn ghost" type="button" onClick={onHome} style={{ padding: '.45rem .9rem' }}>Home</button>
          <button className="btn" type="button" onClick={onJoin} style={{ padding: '.45rem .9rem' }}>Log in</button>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '1rem', display: 'grid', gap: '.9rem', alignContent: 'start' }}>
        <div style={{ textAlign: 'center' }}>
          <h2 style={{ margin: 0 }}>Meet genuine, marriage-minded singles</h2>
          <p style={{ color: 'var(--muted)', margin: '.4rem 0 0' }}>Free to join. Sign up to see photos, swipe, match and chat.</p>
        </div>
        <Promo onBook={onBook} onPremium={onJoin} />
        {list.length === 0 && (
          <div style={{ border: '1px solid var(--line)', borderRadius: 16, background: 'var(--surface)', padding: '1.2rem', textAlign: 'center' }}>
            <b>Be one of the first members</b>
            <p style={{ color: 'var(--muted)', margin: '.4rem 0 0' }}>Create your free profile and start meeting people.</p>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.7rem' }}>
          {list.map((r, i) => (
            <button key={i} type="button" onClick={onJoin} style={{ position: 'relative', padding: 0, border: '1px solid var(--line)', borderRadius: 16, overflow: 'hidden', background: 'var(--surface)', cursor: 'pointer', aspectRatio: '3/4', color: '#fff', textAlign: 'left' }}>
              <Silhouette />
              <span style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,.55)', fontSize: '.7rem', fontWeight: 700, padding: '.2rem .5rem', borderRadius: 999 }}>{'\u{1F512}'} Join to see</span>
              <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '1.6rem .6rem .5rem', background: 'linear-gradient(transparent, rgba(0,0,0,.8))', fontWeight: 700 }}>
                Member, {r.age}
                <span style={{ display: 'block', fontWeight: 400, fontSize: '.8rem', opacity: 0.85 }}>{r.country || ''}</span>
              </span>
            </button>
          ))}
        </div>
        <button className="btn" type="button" onClick={onJoin}>Sign up free</button>
      </div>
      <nav style={{ display: 'flex', borderTop: '1px solid var(--line)', background: 'var(--surface)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {navItem('Members', 'grid', onJoin, true)}
        {navItem('Swipe', 'flame', onJoin, false)}
        {navItem('Likes', 'heart', onJoin, false)}
        {navItem('Chat', 'chat', onJoin, false)}
        {navItem('Book', 'cal', onBook, false)}
      </nav>
    </div>
  )
}

function Dating({ uid, me, onEdit, onReport, onClose, onAdmin, onBook }) {
  const [tab, setTab] = useState('explore')
  const [homeView, setHomeView] = useState('recommend')
  const [showSettings, setShowSettings] = useState(false)
  const [deck, setDeck] = useState(null)
  const [filters, setFilters] = useState({ minAge: '', maxAge: '', country: '', city: '' })
  const [showFilters, setShowFilters] = useState(false)
  const [matchPop, setMatchPop] = useState(null)
  const [matches, setMatches] = useState(null)
  const [chat, setChat] = useState(null)
  const [msgs, setMsgs] = useState([])
  const [text, setText] = useState('')
  const [left, setLeft] = useState(undefined)
  const [err, setErr] = useState('')
  const [touchX, setTouchX] = useState(null)
  const [busy, setBusy] = useState(false)
  const endRef = useRef(null)
  const [unread, setUnread] = useState([])
  const [last, setLast] = useState(null)
  const [likes, setLikes] = useState(null)
  const [explore, setExplore] = useState(null)
  const [peek, setPeek] = useState(null)
  const [liked, setLiked] = useState(null)
  const [likesView, setLikesView] = useState('received')
  const [newLikes, setNewLikes] = useState(0)
  const [toast, setToast] = useState('')
  const prevU = useRef(0)
  const prevL = useRef(0)

  async function refreshLeft() {
    const { data, error } = await supabase.rpc('free_messages_left')
    if (!error) setLeft(data)
  }

  async function loadDeck() {
    setDeck(null)
    const { data: list, error } = await supabase.from('match_profiles').select('*').eq('status', 'approved').neq('user_id', uid).order('created_at', { ascending: false })
    const { data: done } = await supabase.from('swipes').select('to_user').eq('from_user', uid)
    if (error) { setErr('Could not load members. Please try again.'); setDeck([]); return }
    const seen = new Set((done || []).map((s) => s.to_user))
    const { data: vs } = await supabase.from('verified_members').select('user_id')
    const ver = new Set((vs || []).map((v) => v.user_id))
    const { data: bl } = await supabase.rpc('my_block_list')
    const blocked = new Set(bl || [])
    setDeck((list || []).filter((p) => !seen.has(p.user_id) && !blocked.has(p.user_id)).map((p) => ({ ...p, verified: ver.has(p.user_id) })))
  }

  async function block(p) {
    const { error } = await supabase.from('blocks').insert({ blocked: p.user_id })
    if (error && !String(error.message).includes('duplicate')) { setErr('Could not block. Please try again.'); return }
    setChat(null)
    setMatches(null)
    setDeck((d) => (d || []).filter((x) => x.user_id !== p.user_id))
    loadMatches()
  }

  async function loadMatches() {
    const { data, error } = await supabase.rpc('my_matches')
    setMatches(error ? [] : data || [])
  }

  async function loadMsgs(other) {
    const { data } = await supabase
      .from('messages')
      .select('*')
      .or(`and(from_user.eq.${uid},to_user.eq.${other}),and(from_user.eq.${other},to_user.eq.${uid})`)
      .order('created_at', { ascending: true })
      .limit(200)
    setMsgs(data || [])
    const incoming = (data || []).filter((m) => m.from_user === other)
    if (incoming.length) {
      markSeen(uid, other, incoming[incoming.length - 1].created_at)
      setUnread((u) => u.filter((x) => x !== other))
    }
  }

  async function refreshUnread() {
    const r = await unreadSenders(uid)
    if (r) setUnread(chat ? r.filter((x) => x !== chat.user_id) : r)
  }

  useEffect(() => { loadDeck(); refreshLeft(); loadLikes() }, [])
  useEffect(() => {
    refreshUnread()
    loadLikes()
    const t = setInterval(() => { refreshUnread(); loadLikes() }, 15000)
    return () => clearInterval(t)
  }, [chat])
  useEffect(() => { if (tab === 'likes' && likes === null) loadLikes() }, [tab, likes])
  useEffect(() => { if (tab === 'likes' && likesView === 'sent' && liked === null) loadLiked() }, [tab, likesView, liked])
  // opening the bell or the Likes tab clears the "new likes" count
  useEffect(() => {
    if ((tab === 'likes' || tab === 'alerts') && likes) { writeLikesSeen(uid, likes.length); setNewLikes(0) }
  }, [tab, likes])
  // pop-up when something new arrives
  useEffect(() => {
    if (unread.length > prevU.current) setToast('\u{1F4AC} New message')
    else if (newLikes > prevL.current) setToast('♥ Someone liked you')
    if (unread.length > prevU.current || newLikes > prevL.current) { try { if (navigator.vibrate) navigator.vibrate(200) } catch (e) { /* ignore */ } }
    prevU.current = unread.length
    prevL.current = newLikes
  }, [unread.length, newLikes])
  useEffect(() => {
    if (!toast) return undefined
    const t = setTimeout(() => setToast(''), 4500)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => { if (tab === 'alerts' && !chat) loadMatches() }, [tab])
  useEffect(() => { if (tab === 'explore' && explore === null) loadExplore() }, [tab, explore])
  useEffect(() => { if (tab === 'matches' && !chat) loadMatches() }, [tab, chat])
  useEffect(() => {
    if (!chat) return undefined
    loadMsgs(chat.user_id)
    const t = setInterval(() => loadMsgs(chat.user_id), 4000)
    return () => clearInterval(t)
  }, [chat])
  useEffect(() => { if (endRef.current && endRef.current.scrollIntoView) endRef.current.scrollIntoView({ block: 'nearest' }) }, [msgs.length])

  const f = filters
  const shown = (deck || []).filter((p) =>
    (!f.minAge || p.age >= parseInt(f.minAge, 10)) &&
    (!f.maxAge || p.age <= parseInt(f.maxAge, 10)) &&
    (!f.country.trim() || (p.country || '').toLowerCase().includes(f.country.trim().toLowerCase())) &&
    (!f.city.trim() || (p.city || '').toLowerCase().includes(f.city.trim().toLowerCase()))
  )
  const cur = shown[0]

  async function swipe(p, liked, sup) {
    if (busy || !p) return
    setBusy(true)
    setErr('')
    const { error } = await supabase.from('swipes').upsert({ from_user: uid, to_user: p.user_id, liked, super_like: !!sup })
    if (error) {
      setErr(String(error.message).includes('super_limit') ? 'No Super Likes left today. Free members get 1 a day, Premium gets 5.' : 'Could not save. Please try again.')
      setBusy(false)
      return
    }
    setDeck((d) => (d || []).filter((x) => x.user_id !== p.user_id))
    setPeek(null)
    setLikes(null)
    setLiked(null)
    setExplore(null)
    setLast(p)
    if (liked) {
      const { data } = await supabase.rpc('is_match', { a: uid, b: p.user_id })
      if (data === true) { setMatchPop(p); setMatches(null); setLast(null) }
    }
    setBusy(false)
  }

  async function undo() {
    if (!last || busy) return
    setBusy(true)
    const { error } = await supabase.from('swipes').delete().eq('from_user', uid).eq('to_user', last.user_id)
    if (error) setErr('Could not undo. Please try again.')
    else { setDeck((d) => [last, ...(d || []).filter((x) => x.user_id !== last.user_id)]); setLast(null); setLikes(null); setLiked(null); setExplore(null); setTab('discover') }
    setBusy(false)
  }

  async function invite() {
    const data = { title: 'AlexisTheFootballer Matches', text: 'Join me on AlexisTheFootballer Matches', url: 'https://alexisthefootballer.vercel.app' }
    try {
      if (navigator.share) await navigator.share(data)
      else { await navigator.clipboard.writeText(data.url); setErr('Link copied. Send it to a friend.') }
    } catch (e) { /* cancelled */ }
  }

  async function loadLikes() {
    const { data, error } = await supabase.rpc('likes_received')
    if (error) { setLikes((l) => (l === null ? [] : l)); return }
    const list = data || []
    setLikes(list)
    let seen = readLikesSeen(uid)
    if (seen === null || seen > list.length) { seen = list.length; writeLikesSeen(uid, seen) }
    setNewLikes(Math.max(0, list.length - seen))
  }

  // people I liked
  async function loadLiked() {
    const { data: sw, error } = await supabase.from('swipes').select('to_user, super_like, created_at').eq('from_user', uid).eq('liked', true).order('created_at', { ascending: false })
    if (error) { setLiked([]); return }
    const ids = (sw || []).map((s) => s.to_user)
    if (!ids.length) { setLiked([]); return }
    const { data: profs } = await supabase.from('match_profiles').select('*').in('user_id', ids).eq('status', 'approved')
    const { data: vs } = await supabase.from('verified_members').select('user_id')
    const ver = new Set((vs || []).map((v) => v.user_id))
    const { data: bl } = await supabase.rpc('my_block_list')
    const blocked = new Set(bl || [])
    const byId = {}
    ;(profs || []).forEach((p) => { byId[p.user_id] = { ...p, verified: ver.has(p.user_id) } })
    setLiked(ids.filter((id) => byId[id] && !blocked.has(id)).map((id) => ({ ...byId[id], super_like: (sw.find((s) => s.to_user === id) || {}).super_like })))
  }

  async function loadExplore() {
    const { data: list } = await supabase.from('match_profiles').select('*').eq('status', 'approved').neq('user_id', uid).order('created_at', { ascending: false })
    const { data: bl } = await supabase.rpc('my_block_list')
    const blocked = new Set(bl || [])
    const { data: vs } = await supabase.from('verified_members').select('user_id')
    const ver = new Set((vs || []).map((v) => v.user_id))
    setExplore((list || []).filter((p) => !blocked.has(p.user_id)).map((p) => ({ ...p, verified: ver.has(p.user_id) })))
  }

  async function openPeek(id) {
    logVisit(uid, id)
    const { data } = await supabase.from('match_profiles').select('*').eq('user_id', id).eq('status', 'approved').maybeSingle()
    if (!data) { setErr('This profile is not available.'); return }
    const { data: v } = await supabase.from('verified_members').select('user_id').eq('user_id', id).maybeSingle()
    setPeek({ ...data, verified: !!v })
  }

  async function send(e) {
    e.preventDefault()
    const body = text.trim()
    if (!body || busy || left === 0) return
    setBusy(true)
    const { error } = await supabase.from('messages').insert({ to_user: chat.user_id, body })
    setBusy(false)
    if (error) { setErr('Message not sent. You may have used your free messages for today.'); refreshLeft(); return }
    setText('')
    setErr('')
    await loadMsgs(chat.user_id)
    refreshLeft()
  }

  const [delId, setDelId] = useState(null)
  async function delMsg(m) {
    if (!window.confirm('Delete this message?')) return
    const mm = /chat-media\/(.+?)(\||$)/.exec(String(m.body))
    const { error } = await supabase.from('messages').delete().eq('id', m.id)
    if (error) { window.alert('Could not delete the message: ' + (error.message || error.code)); return }
    if (mm) { try { await supabase.storage.from('chat-media').remove([decodeURIComponent(mm[1])]) } catch (e) { /* ignore */ } }
    setDelId(null)
    setMsgs((a) => a.filter((x) => x.id !== m.id))
  }

  async function sendBody(body) {
    if (!chat || left === 0) return false
    const { error } = await supabase.from('messages').insert({ to_user: chat.user_id, body })
    if (error) { refreshLeft(); return false }
    await loadMsgs(chat.user_id)
    refreshLeft()
    return true
  }

  function openChat(p) { setMatchPop(null); setErr(''); setMsgs([]); setChat(p); setTab('matches') }

  const status = left === null ? 'Premium: unlimited messages' : typeof left === 'number' ? left + ' free messages left today' : ''
  const [showInfo, setShowInfo] = useState(false)
  useEffect(() => { setShowInfo(false) }, [cur && cur.user_id])
  const isNew = cur && cur.created_at && Date.now() - new Date(cur.created_at).getTime() < 7 * 86400000

  const Ico = ({ d, size = 26, fill = 'none' }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  )
  const ICON = {
    flame: 'M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3 0-6 1-9z',
    chat: 'M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.5A8 8 0 1 1 21 12z',
    person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    x: 'M6 6l12 12M18 6L6 18',
    heart: 'M12 21s-7-4.4-9.3-9A5.2 5.2 0 0 1 12 6a5.2 5.2 0 0 1 9.3 6c-2.3 4.6-9.3 9-9.3 9z',
    up: 'M12 19V6M6 11l6-6 6 6',
    filter: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0',
    undo: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
    star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z',
    send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
    compass: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM15.5 8.5l-2 5-5 2 2-5z',
    pin: 'M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    grid: NAVI.grid,
    cal: NAVI.cal,
    bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
    video: 'M23 7l-7 5 7 5V7zM1 5h15v14H1z',
  }
  const navBtn = (id, label, icon, badge, go) => {
    const on = !go && (tab === id || (id === 'explore' && (tab === 'discover' || tab === 'likes')))
    return (
      <button type="button" onClick={go || (() => { setChat(null); setTab(id); setErr('') })}
        style={{ flex: 1, border: 0, background: 'none', color: on ? 'var(--accent)' : 'var(--muted)', font: '700 .8rem var(--body)', cursor: 'pointer', display: 'grid', placeItems: 'center', gap: 2, padding: '.5rem 0' }}>
        <span style={{ position: 'relative', display: 'inline-grid' }}>
          <Ico d={ICON[icon]} size={26} fill={on && icon === 'flame' ? 'currentColor' : 'none'} />
          {badge > 0 && <span style={{ position: 'absolute', top: -4, right: -10, minWidth: 16, height: 16, borderRadius: 8, background: '#ff3b57', color: '#fff', fontSize: '.65rem', display: 'grid', placeItems: 'center', padding: '0 3px' }}>{badge}</span>}
        </span>
        {label}
      </button>
    )
  }
  const round = { borderRadius: '50%', border: '1px solid rgba(255,255,255,.18)', background: 'rgba(18,18,24,.82)', cursor: 'pointer', display: 'grid', placeItems: 'center' }
  const topBtn = { ...round, width: 44, height: 44, color: '#fff', font: '700 .85rem var(--body)' }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 110, background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '.5rem .9rem', borderBottom: '1px solid var(--line)', background: 'var(--surface)' }}>
        <button type="button" onClick={onClose} aria-label="Home page" style={{ background: 'none', border: 0, color: 'var(--fg)', font: '700 1.05rem var(--display)', cursor: 'pointer', display: 'flex', gap: '.45rem', alignItems: 'center', padding: 0 }}><span aria-hidden="true">{'\u{1F48D}'}</span>AlexisTheFootballer</button>
        <div style={{ display: 'flex', gap: '.2rem' }}>
          <button type="button" aria-label="Notifications" onClick={() => { setChat(null); setTab('alerts'); setErr(''); setToast('') }} style={{ position: 'relative', background: 'none', border: 0, color: tab === 'alerts' ? 'var(--accent)' : 'var(--fg)', cursor: 'pointer', padding: '.3rem' }}>
            <Ico d={ICON.bell} size={24} />
            {unread.length + newLikes > 0 && <span style={{ position: 'absolute', top: 0, right: -2, minWidth: 16, height: 16, borderRadius: 8, background: '#ff3b57', color: '#fff', fontSize: '.65rem', display: 'grid', placeItems: 'center', padding: '0 3px' }}>{unread.length + newLikes}</span>}
          </button>
          <button type="button" aria-label="My profile" onClick={() => { setChat(null); setTab('profile'); setErr('') }} style={{ background: 'none', border: 0, color: tab === 'profile' ? 'var(--accent)' : 'var(--fg)', cursor: 'pointer', padding: '.3rem' }}>
            <Ico d={ICON.person} size={24} />
          </button>
        </div>
      </div>
      {toast && (
        <button type="button" onClick={() => { setToast(''); setChat(null); setTab('alerts') }}
          style={{ position: 'absolute', top: 62, left: 16, right: 16, zIndex: 20, border: '1px solid var(--accent)', borderRadius: 14, background: 'var(--surface)', color: 'var(--fg)', font: '700 1rem var(--body)', padding: '.8rem 1rem', cursor: 'pointer', boxShadow: '0 6px 24px rgba(0,0,0,.5)' }}>
          {toast}
        </button>
      )}
      <IncomingCalls uid={uid} myName={(me && me.display_name) || ''} />
      {(tab === 'explore' || tab === 'discover' || tab === 'likes') && (
        <div style={{ display: 'flex', gap: '.4rem', overflowX: 'auto', padding: '.6rem 1rem .2rem', borderBottom: '1px solid var(--line)', background: 'var(--bg)' }}>
          {[['recommend', 'Recommend'], ['moments', 'Moments'], ['grid', 'Grid'], ['discover', 'Swipe'], ['likes', 'Likes']].map(([k, l]) => {
            const solo = k === 'discover' || k === 'likes'
            const on = solo ? tab === k : tab === 'explore' && homeView === k
            return (
              <button key={k} type="button"
                onClick={() => { if (solo) { setChat(null); setTab(k); setErr('') } else { setChat(null); setTab('explore'); setHomeView(k); setErr('') } }}
                style={{ flex: 'none', border: '1px solid ' + (on ? 'var(--accent)' : 'var(--line)'), background: on ? 'var(--accent)' : 'transparent', color: on ? '#101010' : 'var(--fg)', font: '700 .9rem var(--body)', padding: '.45rem .95rem', borderRadius: 999, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                {l}{k === 'likes' && likes && likes.length > 0 ? ' (' + likes.length + ')' : ''}
              </button>
            )
          })}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, position: 'relative', overflowY: tab === 'discover' ? 'hidden' : 'auto' }}>

        {peek && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 8, background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
            <div style={{ flex: 1, overflowY: 'auto', padding: '1rem', display: 'grid', gap: '1rem', alignContent: 'start' }}>
              <div style={{ borderRadius: 16, overflow: 'hidden' }}><PhotoStrip key={peek.user_id} p={peek} ratio="4/5" /></div>
              <h2 style={{ margin: 0 }}>{peek.display_name}, {peek.age}{peek.verified ? ' ✓' : ''}</h2>
              <div style={{ color: 'var(--muted)' }}>{[peek.city, peek.country].filter(Boolean).join(', ')}</div>
              {peek.about && <p style={{ margin: 0 }}>{peek.about}</p>}
              {peek.looking_for && <p style={{ margin: 0, color: 'var(--muted)' }}><b style={{ color: 'var(--fg)' }}>Looking for:</b> {peek.looking_for}</p>}
              <Details p={peek} />
              <ReportLink key={'r' + peek.user_id} p={peek} onReport={onReport} onBlock={(p) => { setPeek(null); block(p) }} />
            </div>
            <div style={{ display: 'flex', gap: '.8rem', justifyContent: 'center', alignItems: 'center', padding: '.7rem', borderTop: '1px solid var(--line)', background: 'var(--surface)' }}>
              <button className="btn ghost" type="button" onClick={() => setPeek(null)}>Back</button>
              <GiftButton to={peek.user_id} name={peek.display_name} label="" />
              <button type="button" aria-label="Pass" disabled={busy} onClick={() => swipe(peek, false)} style={{ ...round, width: 64, height: 64, color: '#fff' }}><Ico d={ICON.x} size={28} /></button>
              <button type="button" aria-label="Like" disabled={busy} onClick={() => swipe(peek, true)} style={{ ...round, width: 64, height: 64, color: '#ff3b57' }}><Ico d={ICON.heart} size={30} /></button>
            </div>
          </div>
        )}

        {err && <p role="alert" style={{ position: 'absolute', top: 70, left: 12, right: 12, zIndex: 5, margin: 0, padding: '.5rem .8rem', borderRadius: 12, background: 'rgba(0,0,0,.8)', color: '#ff8a8a', textAlign: 'center' }}>{err}</p>}

        {matchPop && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(5,10,24,.94)', display: 'grid', placeItems: 'center', padding: '1.2rem' }}>
            <div style={{ ...box, textAlign: 'center', display: 'grid', gap: '1rem', maxWidth: 420, width: '100%' }}>
              <h2 style={{ color: 'var(--accent)' }}>It's a match!</h2>
              {matchPop.photo_url && <img src={matchPop.photo_url} alt="" style={{ width: 160, height: 160, borderRadius: '50%', objectFit: 'cover', margin: '0 auto' }} />}
              <p>You and <b>{matchPop.display_name}</b> like each other.</p>
              <button className="btn" type="button" onClick={() => openChat(matchPop)}>Send a message</button>
              <button className="btn ghost" type="button" onClick={() => setMatchPop(null)}>Keep swiping</button>
            </div>
          </div>
        )}

        {tab === 'discover' && (
          <div style={{ position: 'absolute', inset: 0 }}>
            {deck === null && <p style={{ color: 'var(--muted)', textAlign: 'center', paddingTop: '40vh' }}>Loading...</p>}

            {deck !== null && !cur && (
              <div style={{ height: '100%', display: 'grid', placeItems: 'center', padding: '1.2rem' }}>
                <div style={{ ...box, textAlign: 'center', display: 'grid', gap: '.8rem', maxWidth: 420, width: '100%' }}>
                  <b>No more profiles for now</b>
                  <p style={{ color: 'var(--muted)', margin: 0 }}>{deck.length > 0 ? 'No one matches your filters. Try clearing them.' : 'You have seen everyone. New members are approved often, so check back soon.'}</p>
                  <button className="btn" type="button" onClick={loadDeck}>Refresh</button>
                  <button className="btn ghost" type="button" onClick={() => setShowFilters((v) => !v)}>Filters</button>
                </div>
              </div>
            )}

            {cur && (
              <div
                onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
                onTouchEnd={(e) => {
                  if (touchX === null) return
                  const dx = e.changedTouches[0].clientX - touchX
                  setTouchX(null)
                  if (dx > 90) swipe(cur, true)
                  else if (dx < -90) swipe(cur, false)
                }}
                style={{ position: 'absolute', inset: 0 }}>
                <PhotoStrip key={cur.user_id} p={cur} fill dotsTop={14}>
                  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '5rem 1.1rem 1rem', background: 'linear-gradient(transparent, rgba(0,0,0,.88))', color: '#fff', pointerEvents: 'none' }}>
                    {isNew && <span style={{ display: 'inline-block', background: '#fff', color: '#111', fontWeight: 700, fontSize: '.9rem', padding: '.25rem .8rem', borderRadius: 999, marginBottom: '.5rem' }}>New here</span>}
                    <div style={{ fontSize: '2rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                      {cur.display_name} {cur.age}
                      {cur.verified && <span title="Verified" style={{ background: '#1d9bf0', borderRadius: '50%', display: 'inline-grid', placeItems: 'center', width: '1.5rem', height: '1.5rem', fontSize: '.95rem' }}>✓</span>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', opacity: 0.9 }}><Ico d={ICON.pin} size={18} />{[cur.city, cur.country].filter(Boolean).join(', ') || 'Location not shown'}</div>
                  </div>
                  <button type="button" aria-label="More about this member" onClick={() => setShowInfo(true)} style={{ ...round, position: 'absolute', right: 16, bottom: 104, width: 48, height: 48, color: '#fff' }}><Ico d={ICON.up} size={24} /></button>
                  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 14, display: 'flex', gap: '.7rem', justifyContent: 'center', alignItems: 'center' }}>
                    <button type="button" aria-label="Undo" disabled={busy || !last} onClick={undo} style={{ ...round, width: 50, height: 50, color: '#f5c542', opacity: last ? 1 : 0.4 }}><Ico d={ICON.undo} size={22} /></button>
                    <button type="button" aria-label="Pass" disabled={busy} onClick={() => swipe(cur, false)} style={{ ...round, width: 72, height: 72, color: '#fff' }}><Ico d={ICON.x} size={32} /></button>
                    <button type="button" aria-label="Super Like" disabled={busy} onClick={() => swipe(cur, true, true)} style={{ ...round, width: 50, height: 50, color: '#5aa0ff' }}><Ico d={ICON.star} size={22} /></button>
                    <button type="button" aria-label="Like" disabled={busy} onClick={() => swipe(cur, true)} style={{ ...round, width: 72, height: 72, color: '#ff3b57' }}><Ico d={ICON.heart} size={34} /></button>
                    <button type="button" aria-label="Invite a friend" onClick={invite} style={{ ...round, width: 50, height: 50, color: '#5aa0ff' }}><Ico d={ICON.send} size={22} /></button>
                  </div>
                </PhotoStrip>
              </div>
            )}

            <div style={{ position: 'absolute', top: 30, left: 12, right: 12, display: 'flex', justifyContent: 'space-between', pointerEvents: 'none' }}>
              <button type="button" aria-label="Filters" onClick={() => setShowFilters((v) => !v)} style={{ ...topBtn, pointerEvents: 'auto' }}><Ico d={ICON.filter} size={22} /></button>
              <button type="button" onClick={onClose} style={{ ...topBtn, width: 'auto', padding: '0 1rem', borderRadius: 999, pointerEvents: 'auto' }}>Close</button>
            </div>

            {showFilters && (
              <div style={{ ...box, position: 'absolute', top: 84, left: 12, right: 12, zIndex: 6, display: 'grid', gap: '.6rem' }}>
                <div style={{ display: 'flex', gap: '.6rem' }}>
                  <input style={input} type="number" placeholder="Min age" value={filters.minAge} onChange={(e) => setFilters({ ...filters, minAge: e.target.value })} />
                  <input style={input} type="number" placeholder="Max age" value={filters.maxAge} onChange={(e) => setFilters({ ...filters, maxAge: e.target.value })} />
                </div>
                <input style={input} placeholder="Country" value={filters.country} onChange={(e) => setFilters({ ...filters, country: e.target.value })} />
                <input style={input} placeholder="City" value={filters.city} onChange={(e) => setFilters({ ...filters, city: e.target.value })} />
                <div style={{ display: 'flex', gap: '.6rem' }}>
                  <button className="btn ghost" type="button" onClick={() => setFilters({ minAge: '', maxAge: '', country: '', city: '' })}>Clear</button>
                  <button className="btn" type="button" onClick={() => setShowFilters(false)}>Done</button>
                </div>
              </div>
            )}

            {cur && showInfo && (
              <div style={{ position: 'absolute', inset: 0, zIndex: 7, background: 'var(--bg)', overflowY: 'auto', padding: '1rem 1rem 2rem', display: 'grid', gap: '1rem', alignContent: 'start' }}>
                <button className="btn ghost" type="button" onClick={() => setShowInfo(false)}>Back to photos</button>
                <h2 style={{ margin: 0 }}>{cur.display_name}, {cur.age}{cur.verified ? ' ✓' : ''}</h2>
                <div style={{ color: 'var(--muted)' }}>{[cur.city, cur.country].filter(Boolean).join(', ')}</div>
                {cur.about && <p style={{ margin: 0 }}>{cur.about}</p>}
                {cur.looking_for && <p style={{ margin: 0, color: 'var(--muted)' }}><b style={{ color: 'var(--fg)' }}>Looking for:</b> {cur.looking_for}</p>}
                <Details p={cur} />
                <ReportLink key={cur.user_id} p={cur} onReport={onReport} onBlock={block} />
              </div>
            )}
          </div>
        )}

        {tab === 'explore' && (
          <div style={{ padding: '1rem', display: 'grid', gap: '.8rem', alignContent: 'start' }}>
            {left !== null && <Promo onBook={onBook} onPremium={() => { window.open(PAY, '_blank', 'noopener') }} />}
            {homeView === 'recommend' && <Recommend uid={uid} members={explore} onOpen={openPeek} />}
            {homeView === 'moments' && <Moments uid={uid} isAdmin={!!onAdmin} onOpen={openPeek} />}
            {homeView === 'grid' && (
              <>
                {explore === null && <p style={{ color: 'var(--muted)', textAlign: 'center' }}>Loading...</p>}
                {explore !== null && explore.length === 0 && <div style={{ ...box, textAlign: 'center' }}>No other members yet.</div>}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.7rem' }}>
                  {(explore || []).map((p) => <Tile key={p.user_id} p={p} onClick={() => openPeek(p.user_id)} />)}
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'live' && (
          <div style={{ padding: '1rem', display: 'grid', gap: '.8rem', alignContent: 'start' }}>
            <h2 style={{ margin: 0 }}>Live</h2>
            <LiveRooms uid={uid} myName={(me && me.display_name) || ''} onOpen={openPeek} />
          </div>
        )}

        {tab === 'alerts' && (
          <div style={{ padding: '1rem', display: 'grid', gap: '.8rem', alignContent: 'start' }}>
            <h2 style={{ margin: 0 }}>Notifications</h2>
            <HiList uid={uid} onOpen={openPeek} />
            {newLikes > 0 && (
              <button type="button" onClick={() => { setLikesView('received'); setTab('likes') }}
                style={{ ...box, display: 'flex', gap: '.9rem', alignItems: 'center', textAlign: 'left', cursor: 'pointer', color: 'var(--fg)', font: 'inherit' }}>
                <span style={{ color: '#ff3b57', fontSize: '1.6rem' }}>{'♥'}</span>
                <span><b>{newLikes === 1 ? 'Someone liked you' : newLikes + ' people liked you'}</b><br /><span style={{ color: 'var(--muted)' }}>Tap to see</span></span>
              </button>
            )}
            {unread.map((id) => {
              const m = (matches || []).find((x) => x.user_id === id)
              return (
                <button key={id} type="button" onClick={() => (m ? openChat(m) : (setChat(null), setTab('matches')))}
                  style={{ ...box, display: 'flex', gap: '.9rem', alignItems: 'center', textAlign: 'left', cursor: 'pointer', color: 'var(--fg)', font: 'inherit' }}>
                  {m && m.photo_url ? <img src={m.photo_url} alt="" style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover' }} /> : <span style={{ fontSize: '1.6rem' }}>{'\u{1F4AC}'}</span>}
                  <span><b>{m ? 'New message from ' + m.display_name : 'New message'}</b><br /><span style={{ color: 'var(--muted)' }}>Tap to open the chat</span></span>
                </button>
              )
            })}
            {newLikes === 0 && unread.length === 0 && (
              <div style={{ ...box, textAlign: 'center' }}><b>Nothing new right now</b><p style={{ color: 'var(--muted)' }}>You will see new messages and new likes here.</p></div>
            )}
          </div>
        )}

        {tab === 'likes' && (
          <div style={{ padding: '1rem', display: 'grid', gap: '.8rem', alignContent: 'start' }}>
            <h2 style={{ margin: 0 }}>Likes</h2>
            <div style={{ display: 'flex', gap: '.5rem' }}>
              {[['received', 'Liked you'], ['sent', 'You liked']].map(([id, label]) => (
                <button key={id} type="button" onClick={() => setLikesView(id)}
                  style={{ flex: 1, padding: '.6rem', borderRadius: 999, border: '1px solid ' + (likesView === id ? 'var(--accent)' : 'var(--line)'), background: likesView === id ? 'var(--accent)' : 'transparent', color: likesView === id ? '#111' : 'var(--fg)', font: '700 .95rem var(--body)', cursor: 'pointer' }}>
                  {label}
                </button>
              ))}
            </div>

            {likesView === 'received' && (
              <>
                {likes === null && <p style={{ color: 'var(--muted)', textAlign: 'center' }}>Loading...</p>}
                {likes !== null && likes.length === 0 && <div style={{ ...box, textAlign: 'center' }}><b>No new likes yet</b><p style={{ color: 'var(--muted)' }}>When someone likes you, they show up here.</p></div>}
                {likes !== null && likes.length > 0 && left !== null && (
                  <UpgradeBox title={likes.length + (likes.length === 1 ? ' person likes you' : ' people like you') + '. Go Premium to see who.'} />
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.7rem' }}>
                  {(likes || []).map((p, i) => (
                    p.user_id
                      ? <Tile key={p.user_id} p={p} onClick={() => openPeek(p.user_id)} badge={p.super_like ? '★ Super Like' : ''} />
                      : <div key={i} style={{ ...box, aspectRatio: '3/4', display: 'grid', placeItems: 'center', color: '#ff3b57', fontSize: '2.2rem' }}>{p.super_like ? '★' : '♥'}</div>
                  ))}
                </div>
              </>
            )}

            {likesView === 'sent' && (
              <>
                {liked === null && <p style={{ color: 'var(--muted)', textAlign: 'center' }}>Loading...</p>}
                {liked !== null && liked.length === 0 && <div style={{ ...box, textAlign: 'center' }}><b>You have not liked anyone yet</b><p style={{ color: 'var(--muted)' }}>People you like show up here.</p></div>}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.7rem' }}>
                  {(liked || []).map((p) => <Tile key={p.user_id} p={p} onClick={() => openPeek(p.user_id)} badge={p.super_like ? '★ Super Like' : ''} />)}
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'matches' && !chat && (
          <div style={{ padding: '1rem', display: 'grid', gap: '.8rem', alignContent: 'start' }}>
            <h2 style={{ margin: 0 }}>Chat</h2>
            {status && <div style={{ color: left === null ? 'var(--ok)' : 'var(--muted)', fontSize: '.9rem' }}>{status}</div>}
            {matches === null && <p style={{ color: 'var(--muted)', textAlign: 'center' }}>Loading...</p>}
            {matches !== null && matches.length === 0 && (
              <div style={{ ...box, textAlign: 'center' }}>
                <b>No matches yet</b>
                <p style={{ color: 'var(--muted)' }}>When you and another member both tap Like, they appear here and you can chat.</p>
              </div>
            )}
            {(matches || []).map((m) => (
              <button key={m.user_id} type="button" onClick={() => openChat(m)}
                style={{ ...box, display: 'flex', gap: '.9rem', alignItems: 'center', textAlign: 'left', cursor: 'pointer', color: 'var(--fg)', font: 'inherit' }}>
                {m.photo_url && <img src={m.photo_url} alt="" style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover' }} />}
                <span><b>{m.display_name}, {m.age}</b><br /><span style={{ color: 'var(--muted)' }}>{[m.city, m.country].filter(Boolean).join(', ')}</span></span>
                <span style={{ marginLeft: 'auto', color: unread.includes(m.user_id) ? '#ff3b57' : 'var(--accent)', fontWeight: unread.includes(m.user_id) ? 700 : 400 }}>{unread.includes(m.user_id) ? '● New message' : 'Chat'}</span>
              </button>
            ))}
          </div>
        )}

        {tab === 'matches' && chat && (
          <div style={{ padding: '1rem', display: 'grid', gap: '.8rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.8rem' }}>
              <button className="btn ghost" type="button" onClick={() => { setChat(null); setErr('') }}>Back</button>
              {chat.photo_url && <img src={chat.photo_url} alt="" style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover' }} />}
              <b style={{ flex: 1 }}>{chat.display_name}</b>
            </div>
            {status && <div style={{ color: left === null ? 'var(--ok)' : 'var(--muted)', fontSize: '.9rem' }}>{status}</div>}
            <div style={{ ...box, maxHeight: '50vh', minHeight: 180, overflowY: 'auto', display: 'grid', gap: '.5rem', alignContent: 'start' }}>
              {msgs.length === 0 && <p style={{ color: 'var(--muted)', textAlign: 'center' }}>Say hello to {chat.display_name}.</p>}
              {msgs.map((m) => (
                <div key={m.id} style={{ justifySelf: m.from_user === uid ? 'end' : 'start', maxWidth: '82%', padding: '.55rem .8rem', borderRadius: 16, background: m.from_user === uid ? 'var(--accent)' : 'var(--soft)', color: m.from_user === uid ? 'var(--accent-fg)' : 'var(--fg)', wordBreak: 'break-word' }}>
                  <MsgBody body={m.body} />
                  <div style={{ fontSize: '.7rem', opacity: 0.85, textAlign: 'right', display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10 }}>
                    <span>{fmtTime(m.created_at)}</span>
                    {m.from_user === uid && <button type="button" aria-label="Delete message" onClick={(e) => { e.stopPropagation(); delMsg(m) }} style={{ border: 0, background: 'rgba(0,0,0,.18)', borderRadius: 999, padding: '.2rem .55rem', cursor: 'pointer', fontSize: '.85rem', color: 'inherit' }}>{'\u{1F5D1}\uFE0F'} Delete</button>}
                  </div>
                </div>
              ))}
              <div ref={endRef} />
            </div>
            {left === 0 ? (
              <UpgradeBox title="You used your 10 free messages for today" />
            ) : (
              <ChatBar uid={uid} chat={chat} text={text} setText={setText} onSendText={send} sendBody={sendBody} disabled={busy} myName={(me && me.display_name) || ''} />
            )}
            <p style={{ color: 'var(--muted)', fontSize: '.85rem', margin: 0 }}>Never share money, bank or card details in chat. Report anyone who asks.</p>
            <ReportLink p={chat} onReport={onReport} onBlock={block} />
          </div>
        )}

        {tab === 'profile' && (() => {
          const isWoman = me && /^(w|f)/i.test(String(me.gender || '').trim())
          const myId = (uid.replace(/\D/g, '') + '00000000').slice(0, 8)
          const cardL = { background: '#ffffff', border: '1px solid #f1e4da', borderRadius: 22, boxShadow: '0 2px 10px rgba(180,120,90,.08)' }
          return (
            <div style={{ '--bg': '#fff8f3', '--surface': '#ffffff', '--fg': '#1d1d1f', '--muted': '#8a8a90', '--line': '#f1e4da', background: '#fff8f3', color: '#1d1d1f', minHeight: '100%', paddingBottom: '1.5rem' }}>
              <div style={{ position: 'relative', height: 150, background: 'linear-gradient(135deg,#ffd9a8 0%,#ffc6c9 55%,#ffb3cf 100%)' }}>
                <svg viewBox="0 0 400 60" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, right: 0, bottom: -1, width: '100%', height: 60 }}>
                  <path d="M0 40 C 90 0, 170 10, 250 38 C 310 58, 360 50, 400 44 L400 60 L0 60 Z" fill="#fff8f3" />
                  <path d="M0 40 C 90 0, 170 10, 250 38 C 310 58, 360 50, 400 44" fill="none" stroke="#ffb6c9" strokeWidth="1.2" />
                </svg>
              </div>
              <div style={{ padding: '0 1rem', marginTop: -62, display: 'grid', gap: '.8rem' }}>
                <div style={{ position: 'relative', width: 104, height: 104 }}>
                  {me && me.photo_url
                    ? <img src={me.photo_url} alt="" style={{ width: 104, height: 104, borderRadius: '50%', objectFit: 'cover', border: '4px solid #fff', boxShadow: '0 2px 10px rgba(0,0,0,.15)' }} />
                    : <span style={{ display: 'block', width: 104, height: 104, borderRadius: '50%', background: '#eadbd0', border: '4px solid #fff' }} />}
                  <button type="button" aria-label="Edit photo" onClick={onEdit} style={{ position: 'absolute', right: 0, bottom: 4, width: 30, height: 30, borderRadius: '50%', border: '2px solid #fff', background: '#ff5c7c', color: '#fff', cursor: 'pointer', fontSize: '.85rem', lineHeight: 1 }}>{'\u270E'}</button>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '.6rem' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ font: '800 1.6rem var(--body)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{me ? me.display_name : 'Me'}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginTop: 4, color: '#6d6d73' }}>
                      {me && me.age ? <span style={{ background: isWoman ? '#ff6fa5' : '#2f8cff', color: '#fff', font: '700 .85rem var(--body)', padding: '.1rem .55rem', borderRadius: 999 }}>{isWoman ? '\u2640' : '\u2642'} {me.age}</span> : null}
                      {me && me.details && me.details.height ? <span>{'\u00B7'} {me.details.height}cm</span> : null}
                    </div>
                    <div style={{ marginTop: 6, color: '#6d6d73', display: 'flex', alignItems: 'center', gap: '.4rem' }}>
                      ID: {myId}
                      <button type="button" aria-label="Copy ID" onClick={() => { try { navigator.clipboard.writeText(myId) } catch (e) {} }} style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: '1rem', padding: 0 }}>{'\u{1F4CB}'}</button>
                    </div>
                  </div>
                  <button type="button" onClick={onEdit} style={{ border: '2px solid #1d1d1f', background: 'transparent', color: '#1d1d1f', font: 'italic 800 1rem var(--body)', padding: '.35rem .9rem', borderRadius: 999, cursor: 'pointer' }}>Profile {'\u25B8'}</button>
                </div>

                <button type="button" onClick={() => { try { window.dispatchEvent(new Event('open-svip')) } catch (e) {} }} style={{ border: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '.6rem', padding: '1rem 1.1rem', borderRadius: 999, background: 'linear-gradient(100deg,#1f1410 0%,#3a2518 50%,#b99a72 100%)', color: '#fff', textAlign: 'left' }}>
                  <span style={{ fontSize: '1.6rem' }}>{'\u{1F451}'}</span>
                  <b style={{ font: 'italic 900 1.5rem var(--body)', color: '#f2c27a' }}>SVIP</b>
                  <span style={{ flex: 1, textAlign: 'right', fontSize: '.95rem' }}>Exclusive for top clients. {'\u203A'}</span>
                </button>

                <MeStats uid={uid} onOpen={openPeek} />
                <WalletCard uid={uid} isAdmin={!!onAdmin} />

                <div style={{ ...cardL, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '.4rem', padding: '1rem .4rem' }}>
                  {[
                    ['\u{1F4C5}', 'Book', onBook],
                    ['\u{1F9D1}\u200D\u{1F4BC}', 'Personal details', onEdit],
                    ...(onAdmin ? [['\u{1F6E1}\uFE0F', 'Admin', onAdmin]] : []),
                    ['\u2699\uFE0F', 'Settings', () => setShowSettings((v) => !v)],
                  ].map(([ic, lb, fn]) => (
                    <button key={lb} type="button" onClick={fn} style={{ border: 0, background: 'none', color: '#1d1d1f', cursor: 'pointer', display: 'grid', gap: 6, justifyItems: 'center', font: '800 .82rem var(--body)', padding: '.3rem 0' }}>
                      <span style={{ fontSize: '1.9rem' }}>{ic}</span>{lb}
                    </button>
                  ))}
                </div>
                {showSettings && (
                  <div style={{ ...cardL, display: 'grid', gap: '.6rem', padding: '1rem' }}>
                    <button className="btn ghost" type="button" onClick={onClose} style={{ color: '#1d1d1f', borderColor: '#e3d3c6' }}>Back to home page</button>
                    <button className="btn ghost" type="button" onClick={() => supabase.auth.signOut()} style={{ color: '#1d1d1f', borderColor: '#e3d3c6' }}>Sign out</button>
                  </div>
                )}
                {status && <div style={{ color: left === null ? '#1b8a4a' : '#8a8a90', fontSize: '.9rem', textAlign: 'center' }}>{status}</div>}
              </div>
            </div>
          )
        })()}
      </div>

      <nav style={{ display: 'flex', borderTop: '1px solid var(--line)', background: 'var(--surface)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {navBtn('explore', 'Home', 'grid')}
        {navBtn('live', 'Live', 'video')}
        {navBtn('matches', 'Chats', 'chat', unread.length)}
        {navBtn('profile', 'Me', 'person')}
      </nav>
    </div>
  )
}

export default function Matches() {
  const [open, setOpen] = useState(false)
  const [guest, setGuest] = useState(false)
  const [ready, setReady] = useState(false)
  const [preview, setPreview] = useState(null)
  const [uid, setUid] = useState(null)
  const [mine, setMine] = useState(undefined)
  const [others, setOthers] = useState([])
  const [sentTo, setSentTo] = useState([])
  const [form, setForm] = useState({ display_name: '', age: '', gender: '', city: '', country: '', about: '', looking_for: '', ok18: false })
  const [det, setDet] = useState({})
  const [slots, setSlots] = useState([null, null, null, null, null, null])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [editing, setEditing] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)
  const [adminList, setAdminList] = useState([])
  const [adminMsg, setAdminMsg] = useState('')
  const [reports, setReports] = useState([])
  const [newMsg, setNewMsg] = useState(0)

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  async function load() {
    const { data: u } = await supabase.auth.getUser()
    const id = u?.user?.id
    if (!id) {
      setUid(null)
      setMine(undefined)
      setGuest(true)
      setReady(true)
      const { data: pv } = await supabase.rpc('public_preview')
      setPreview(pv || [])
      return
    }
    setGuest(false)
    setUid(id)
    const { data: me } = await supabase.from('match_profiles').select('*').eq('user_id', id).maybeSingle()
    setMine(me || null)
    if (me) setDet(me.details || {})
    if (me) setForm({ display_name: me.display_name, age: String(me.age), gender: me.gender || '', city: me.city || '', country: me.country || '', about: me.about || '', looking_for: me.looking_for || '', ok18: true })
    setReady(true)
  }

  useEffect(() => {
    if (open && supabase) load()
  }, [open])

  useEffect(() => {
    if (!supabase) return undefined
    const { data: sub } = supabase.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') load() })
    return () => sub.subscription.unsubscribe()
  }, [])

  function joinNow() {
    const b = document.querySelector('#matches button')
    if (b) b.click()
  }

  function goBook() {
    setOpen(false)
    setTimeout(() => {
      const el = document.getElementById('book')
      if (el) el.scrollIntoView({ behavior: 'smooth' })
    }, 200)
  }

  async function loadAdmin() {
    const { data, error } = await supabase.rpc('admin_list_profiles5')
    if (error) return setAdminMsg('Could not load members.')
    const { data: vs } = await supabase.from('verified_members').select('user_id')
    const ver = new Set((vs || []).map((v) => v.user_id))
    setAdminList((data || []).map((m) => ({ ...m, verified: ver.has(m.user_id) })))
    setAdminMsg('')
    const r = await supabase.rpc('admin_list_reports')
    if (!r.error) setReports(r.data || [])
  }

  async function setVerified(id, on) {
    const { error } = await supabase.rpc('admin_set_verified', { target: id, on_off: on })
    if (error) return setAdminMsg('Could not update. Try again.')
    await loadAdmin()
  }

  async function setPremium(id, days) {
    const { error } = await supabase.rpc('admin_set_premium', { target: id, days })
    if (error) return setAdminMsg('Could not update premium. Try again.')
    await loadAdmin()
  }

  async function setStatus(id, status) {
    const { error } = await supabase.rpc('admin_set_status', { target: id, new_status: status })
    if (error) return setAdminMsg('Could not update. Try again.')
    await loadAdmin()
  }

  useEffect(() => {
    if (!supabase) return undefined
    let stop = false
    async function run() {
      const { data } = await supabase.auth.getUser()
      const id = data && data.user ? data.user.id : null
      if (!id || stop) return
      const r = await unreadSenders(id)
      if (!stop && r) setNewMsg(r.length)
    }
    run()
    const t = setInterval(run, 30000)
    return () => { stop = true; clearInterval(t) }
  }, [open])

  useEffect(() => {
    if (!open || !supabase) return
    supabase.rpc('is_admin').then(({ data }) => setIsAdmin(data === true))
  }, [open])

  if (!supabase) return null

  async function save(e) {
    e.preventDefault()
    setMsg('')
    const age = parseInt(form.age, 10)
    if (form.display_name.trim().length < 2) return setMsg('Please enter your first name.')
    if (!(age >= 18)) return setMsg('You must be 18 or older to join.')
    if (!form.ok18) return setMsg('Please confirm that you are 18 or older.')
    const have = slots.map((f, i) => f || (i === 0 ? mine?.photo_url : (mine?.photos || [])[i - 1]) || null)
    if (have.filter(Boolean).length < 3) return setMsg('Please add at least 3 clear photos of yourself.')
    setBusy(true)
    try {
      const urls = []
      for (let i = 0; i < 6; i++) {
        const f = slots[i]
        if (f) {
          const blob = await shrink(f)
          const path = `${uid}/${i === 0 ? 'photo' : 'photo' + (i + 1)}.jpg`
          const { error: upErr } = await supabase.storage.from('profile-photos').upload(path, blob, { upsert: true, contentType: 'image/jpeg' })
          if (upErr) throw upErr
          urls.push(supabase.storage.from('profile-photos').getPublicUrl(path).data.publicUrl + '?v=' + Date.now())
        } else if (have[i]) urls.push(have[i])
      }
      const photo_url = urls[0]
      const photos = urls.slice(1)
      const details = {}
      for (const f of DETAILS) { const v = String(det[f.k] || '').trim(); if (v) details[f.k] = v.slice(0, f.max || 60) }
      for (const k of ['hobbies', 'prompt']) { const v = String(det[k] || '').trim(); if (v) details[k] = v.slice(0, k === 'hobbies' ? 200 : 200) }
      const row = {
        user_id: uid,
        display_name: form.display_name.trim(),
        age,
        gender: form.gender.trim() || null,
        city: form.city.trim() || null,
        country: form.country.trim() || null,
        about: form.about.trim() || null,
        looking_for: form.looking_for.trim() || null,
        photo_url,
        photos,
        details,
        confirmed_18: true,
        status: 'pending',
        updated_at: new Date().toISOString(),
      }
      const { error } = await supabase.from('match_profiles').upsert(row)
      if (error) throw error
      setEditing(false)
      setSlots([null, null, null, null, null, null])
      await load()
    } catch (err) {
      setMsg('We could not save your profile. Please try again.')
    }
    setBusy(false)
  }

  async function report(p, reason) {
    const { error } = await supabase.from('profile_reports').insert({ reported_user: p.user_id, reason })
    if (error) { setMsg('We could not send the report. Please try again.'); return false }
    return true
  }

  async function request(p) {
    setBusy(true)
    const { error } = await supabase.from('intro_requests').insert({ from_user: uid, to_user: p.user_id })
    setBusy(false)
    if (!error || String(error.message).includes('duplicate')) setSentTo((s) => [...s, p.user_id])
    else setMsg('We could not send that request. Please try again.')
  }

  const showForm = mine === null || editing
  return (
    <>
      <InstallPrompt />
      <section id="matches" style={{ background: 'var(--soft)', padding: '3.5rem 0' }}>
        <div className="wrap" style={{ textAlign: 'center', display: 'grid', gap: '1rem', justifyItems: 'center' }}>
          <h2>Looking for Your Perfect Match?</h2>
          <p style={{ color: 'var(--muted)', maxWidth: 560 }}>
            Join our trusted community of genuine, marriage-minded singles. Free to join: swipe, match and chat. Go Premium for unlimited messages.
          </p>
          <button className="btn" type="button" onClick={() => setOpen(true)}>Open AlexisTheFootballer Matches{newMsg > 0 ? ' \u{1F534} ' + newMsg + ' new' : ''}</button>
        </div>
      </section>

      {open && !ready && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'var(--bg)', color: 'var(--muted)', display: 'grid', placeItems: 'center' }}>Loading...</div>
      )}
      {open && ready && guest && <GuestShell rows={preview} onJoin={joinNow} onHome={() => setOpen(false)} onBook={goBook} />}

      {open && ready && !guest && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'var(--bg)', color: 'var(--fg)', overflowY: 'auto' }}>
          <div className="wrap" style={{ maxWidth: 560, padding: '1.2rem 0 4rem', display: 'grid', gap: '1.2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b style={{ fontFamily: 'var(--display)', fontSize: '1.2rem' }}>AlexisTheFootballer Matches</b>
              <button className="btn ghost" type="button" onClick={() => setOpen(false)}>Home</button>
            </div>

            {isAdmin && (
              <button className="btn" type="button" onClick={() => { const v = !adminOpen; setAdminOpen(v); if (v) loadAdmin() }}>
                {adminOpen ? 'Hide admin panel' : 'Admin: approve members'}
              </button>
            )}

            {isAdmin && adminOpen && (
              <div style={{ ...box, display: 'grid', gap: '1rem' }}>
                <h2 style={{ fontSize: '1.4rem' }}>Members</h2>
                <p style={{ color: 'var(--muted)' }}>Check each profile, then tap Approve (free to join). Tap Make premium only after you see their $30 PayPal payment; it ends by itself after 30 days.</p>
                {adminMsg && <p role="alert" style={{ color: '#ff8a8a' }}>{adminMsg}</p>}
                {adminList.length === 0 && <p style={{ color: 'var(--muted)' }}>No members yet.</p>}
                {adminList.map((m) => (
                  <div key={m.user_id} style={{ border: '1px solid var(--line)', borderRadius: 16, padding: '.9rem', display: 'grid', gap: '.5rem' }}>
                    <div style={{ display: 'flex', gap: '.8rem', alignItems: 'center' }}>
                      {m.photo_url && <img src={m.photo_url} alt="" style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover' }} />}
                      <div>
                        <b>{m.display_name}, {m.age}{m.verified ? ' ✓ Verified' : ''}</b>
                        <div style={{ color: 'var(--muted)', fontSize: '.9rem' }}>{[m.city, m.country].filter(Boolean).join(', ')}</div>
                        <div style={{ color: 'var(--muted)', fontSize: '.9rem' }}>{m.email}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      {allPhotos(m).map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" style={{ width: 56, height: 70, objectFit: 'cover', borderRadius: 8 }} /></a>)}
                      <span style={{ color: allPhotos(m).length >= 3 ? 'var(--ok)' : '#ff8a8a', fontSize: '.9rem' }}>{allPhotos(m).length} photos</span>
                    </div>
                    {m.about && <p style={{ margin: 0 }}>{m.about}</p>}
                    <Details p={m} />
                    {m.looking_for && <p style={{ margin: 0, color: 'var(--muted)' }}><b style={{ color: 'var(--fg)' }}>Looking for:</b> {m.looking_for}</p>}
                    {m.photo_flag && <div style={{ border: '1px solid #ff8a8a', borderRadius: 12, padding: '.5rem .7rem', color: '#ff8a8a' }}>Photo check flagged: {m.photo_flag}. Look at the photos, then Approve or Reject.</div>}
                    {flagsFor(m).length > 0
                      ? <div style={{ border: '1px solid #ff8a8a', borderRadius: 12, padding: '.5rem .7rem', color: '#ff8a8a' }}>Check carefully: {flagsFor(m).join(', ')}</div>
                      : <div style={{ color: 'var(--ok)', fontSize: '.9rem' }}>Auto-check: nothing suspicious in the text</div>}
                    <div>Status: <b style={{ color: m.status === 'approved' ? 'var(--ok)' : m.status === 'rejected' ? '#ff8a8a' : 'var(--accent)' }}>{m.status}</b></div>
                    {m.status === 'approved' && (
                      <div style={{ color: 'var(--muted)', fontSize: '.9rem' }}>
                        {m.premium_until && new Date(m.premium_until) > new Date() ? 'Premium until ' + new Date(m.premium_until).toLocaleDateString() : 'Free member'}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
                      {m.status !== 'approved' && <button className="btn" type="button" onClick={() => setStatus(m.user_id, 'approved')}>Approve</button>}
                      {m.status !== 'rejected' && <button className="btn ghost" type="button" onClick={() => setStatus(m.user_id, 'rejected')}>Reject</button>}
                      {m.status === 'approved' && <button className="btn ghost" type="button" onClick={() => setStatus(m.user_id, 'pending')}>Pause</button>}
                      {m.status === 'approved' && <button className="btn ghost" type="button" onClick={() => setVerified(m.user_id, !m.verified)}>{m.verified ? 'Remove verified' : 'Mark verified'}</button>}
                      {m.status === 'approved' && <button className="btn" type="button" onClick={() => setPremium(m.user_id, 30)}>Make premium (30 days)</button>}
                      {m.status === 'approved' && m.premium_until && new Date(m.premium_until) > new Date() && <button className="btn ghost" type="button" onClick={() => setPremium(m.user_id, 0)}>Remove premium</button>}
                    </div>
                  </div>
                ))}
                <h2 style={{ fontSize: '1.4rem', marginTop: '.5rem' }}>Reports ({reports.length})</h2>
                {reports.length === 0 && <p style={{ color: 'var(--muted)' }}>No reports. All good.</p>}
                {reports.map((r) => (
                  <div key={r.id} style={{ border: '1px solid var(--line)', borderRadius: 16, padding: '.9rem' }}>
                    <b>{r.reported_name}</b>: {r.reason}
                    <div style={{ color: 'var(--muted)', fontSize: '.85rem' }}>Reported by {r.reporter_email}, {new Date(r.created_at).toLocaleDateString()}</div>
                  </div>
                ))}
              </div>
            )}

            {mine === undefined && <p style={{ color: 'var(--muted)' }}>Loading...</p>}

            {mine !== undefined && showForm && (
              <form onSubmit={save} style={{ ...box, display: 'grid', gap: '.6rem' }} noValidate>
                <h2 style={{ fontSize: '1.5rem' }}>{mine ? 'Edit your profile' : 'Create your profile'}</h2>
                <p style={{ color: 'var(--muted)' }}>For singles aged 18 and over who want a serious relationship. Your profile is shown to other members only after it has been approved.</p>
                <label style={lbl}>First name</label>
                <input style={input} value={form.display_name} onChange={set('display_name')} maxLength={60} />
                <label style={lbl}>Age</label>
                <input style={input} type="number" min="18" max="99" value={form.age} onChange={set('age')} />
                <label style={lbl}>Gender</label>
                <input style={input} placeholder="Man / Woman" value={form.gender} onChange={set('gender')} maxLength={30} />
                <label style={lbl}>City</label>
                <input style={input} value={form.city} onChange={set('city')} maxLength={60} />
                <label style={lbl}>Country</label>
                <input style={input} value={form.country} onChange={set('country')} maxLength={60} />
                <label style={lbl}>About you</label>
                <textarea style={input} rows={4} maxLength={600} value={form.about} onChange={set('about')} />
                <label style={lbl}>What you are looking for</label>
                <textarea style={input} rows={3} maxLength={400} value={form.looking_for} onChange={set('looking_for')} />
                <h3 style={{ marginTop: '.6rem' }}>Your photos (at least 3)</h3>
                <p style={{ color: 'var(--muted)', margin: 0 }}>Photo 1 is your main photo. Clear photos of your face and body work best.</p>
                {[0, 1, 2, 3, 4, 5].map((i) => {
                  const cur = slots[i] ? URL.createObjectURL(slots[i]) : (i === 0 ? mine?.photo_url : (mine?.photos || [])[i - 1])
                  return (
                    <div key={i} style={{ display: 'flex', gap: '.8rem', alignItems: 'center' }}>
                      {cur ? <img src={cur} alt="" style={{ width: 64, height: 80, objectFit: 'cover', borderRadius: 10 }} /> : <div style={{ width: 64, height: 80, borderRadius: 10, border: '1px dashed var(--line)' }} />}
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600 }}>Photo {i + 1}{i === 0 ? ' (main)' : i < 3 ? '' : ' (optional)'}</div>
                        <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0] || null; setSlots((a) => a.map((x, k) => (k === i ? f : x))) }} />
                      </div>
                    </div>
                  )
                })}
                <h3 style={{ marginTop: '.8rem' }}>More about you (optional)</h3>
                <label style={lbl}>My hobbies</label>
                <input style={input} placeholder="Football, travel, cooking" value={det.hobbies || ''} maxLength={200} onChange={(e) => setDet((d) => ({ ...d, hobbies: e.target.value }))} />
                <label style={lbl}>A perfect weekend for me</label>
                <input style={input} value={det.prompt || ''} maxLength={200} onChange={(e) => setDet((d) => ({ ...d, prompt: e.target.value }))} />
                {DETAILS.map((f) => (
                  <div key={f.k}>
                    <label style={lbl}>{f.label}</label>
                    {f.options
                      ? (
                        <select style={input} value={det[f.k] || ''} onChange={(e) => setDet((d) => ({ ...d, [f.k]: e.target.value }))}>
                          <option value="">Prefer not to say</option>
                          {f.options.map((o) => <option key={o}>{o}</option>)}
                        </select>
                      )
                      : <input style={input} inputMode={f.num ? 'numeric' : undefined} placeholder={f.hint || ''} value={det[f.k] || ''} maxLength={f.max} onChange={(e) => setDet((d) => ({ ...d, [f.k]: f.num ? e.target.value.replace(/\D/g, '') : e.target.value }))} />}
                  </div>
                ))}
                <label style={{ display: 'flex', gap: '.6rem', alignItems: 'flex-start', marginTop: '.4rem' }}>
                  <input type="checkbox" checked={form.ok18} onChange={set('ok18')} style={{ marginTop: '.3rem' }} />
                  <span>I confirm I am 18 or older, and the details and photo are mine.</span>
                </label>
                <p style={{ color: 'var(--muted)', fontSize: '.9rem' }}>Never share your phone number, address or money details on your profile.</p>
                {msg && <p role="alert" style={{ color: '#ff8a8a' }}>{msg}</p>}
                <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Submit my profile'}</button>
                {mine && <button className="btn ghost" type="button" onClick={() => setEditing(false)}>Cancel</button>}
              </form>
            )}

            {mine && !editing && mine.status !== 'approved' && (
              <div style={{ ...box, display: 'grid', gap: '.8rem' }}>
                <h2 style={{ fontSize: '1.4rem' }}>{mine.status === 'rejected' ? 'Profile not approved' : 'Your profile is waiting for approval'}</h2>
                <p style={{ color: 'var(--muted)' }}>
                  {mine.status === 'rejected'
                    ? 'We could not approve this profile. Please update your photos and details, then submit it again.'
                    : 'Thank you. We check every profile so the community stays genuine. Joining is free. Once your profile is approved, you can swipe, match and chat here.'}
                </p>
                <Card p={mine} />
                <button className="btn ghost" type="button" onClick={() => setEditing(true)}>Edit my profile</button>
              </div>
            )}

            {mine && !editing && mine.status === 'approved' && !(isAdmin && adminOpen) && (
              <Dating uid={uid} me={mine} onEdit={() => setEditing(true)} onReport={report} onClose={() => setOpen(false)} onBook={goBook} onAdmin={isAdmin ? () => { setAdminOpen(true); loadAdmin() } : null} />
            )}
          </div>
        </div>
      )}
    </>
  )
}