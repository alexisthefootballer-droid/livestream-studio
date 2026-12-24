import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import { GiftSheet } from './ChatBar.jsx'

const SDK = [
  'https://cdn.jsdelivr.net/npm/agora-rtc-sdk-ng@4.22.0/AgoraRTC_N-production.js',
  'https://unpkg.com/agora-rtc-sdk-ng@4.22.0/AgoraRTC_N-production.js',
]

function loadSdk() {
  if (window.AgoraRTC) return Promise.resolve(window.AgoraRTC)
  return new Promise((resolve, reject) => {
    let i = 0
    const next = () => {
      if (i >= SDK.length) return reject(new Error('sdk'))
      const s = document.createElement('script')
      s.src = SDK[i++]
      s.onload = () => (window.AgoraRTC ? resolve(window.AgoraRTC) : next())
      s.onerror = () => { s.remove(); next() }
      document.head.appendChild(s)
    }
    next()
  })
}

function Remote({ user }) {
  const ref = useRef(null)
  useEffect(() => {
    if (user.videoTrack && ref.current) user.videoTrack.play(ref.current)
    return () => { try { user.videoTrack && user.videoTrack.stop() } catch (e) {} }
  }, [user, user.videoTrack])
  return <div ref={ref} style={{ width: '100%', height: '100%', background: '#000' }} />
}

function fmtN(n) {
  n = Number(n) || 0
  if (n < 1000) return String(n)
  if (n < 10000) return (n / 1000).toFixed(1) + 'K'
  if (n < 1000000) return Math.round(n / 1000) + 'K'
  return (n / 1000000).toFixed(1) + 'M'
}


// Where each box goes (percent of the video area). Box 0 is the host, boxes 1.. are guest seats.
// Every layout has a fixed set of boxes, shown even when nobody is on stage yet.
function rects(layout) {
  const B = (l, t, w, h) => ({ l, t, w, h })
  const out = []
  if (layout === 'full') out.push(B(0, 0, 100, 100))
  else if (layout === 'panel') {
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
    out.push(B(0, 0, 100, 100), B(72, 62, 26, 17), B(72, 81, 26, 17))
  }
  return out
}
const LAYOUTS = [
  ['panel', 'Fixed Panel'], ['side', 'Side by Side'], ['spot', 'Spotlight'], ['round1', 'Roundtable I'],
  ['round2', 'Roundtable II'], ['full', 'Full Screen'], ['float', 'Floating'], ['fluid', 'Fluid Grid'], ['grid', 'Fixed Grid'],
]

const round = { width: 54, height: 54, borderRadius: '50%', border: '1px solid rgba(255,255,255,.35)', background: 'rgba(255,255,255,.12)', color: '#fff', fontSize: '1.3rem', cursor: 'pointer' }
const pill = { border: '1px solid rgba(255,255,255,.4)', background: 'rgba(255,255,255,.12)', color: '#fff', font: '700 .85rem system-ui,sans-serif', padding: '.5rem .9rem', borderRadius: 999, cursor: 'pointer' }
const goldPill = { ...pill, background: '#d9ae45', borderColor: '#d9ae45', color: '#101010' }

// Full-screen live room or call, running inside the site (Agora).
// mode: 'live' (one host, many watchers, up to 3 guest boxes) or 'call' (two people).
export default function Room({ channel, mode, kind = 'video', isHost = false, hostId, hostName, title, onClose }) {
  const [status, setStatus] = useState('Connecting...')
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [remotes, setRemotes] = useState([])
  const [mic, setMic] = useState(true)
  const [cam, setCam] = useState(true)
  const [count, setCount] = useState(0)
  const [onStage, setOnStage] = useState(false)
  const [hostUid, setHostUid] = useState(null)
  const [guests, setGuests] = useState([])
  const [myId, setMyId] = useState(null)
  const [panel, setPanel] = useState(false)
  const [q, setQ] = useState('')
  const [found, setFound] = useState([])
  const [stats, setStats] = useState(null)
  const [prof, setProf] = useState(null)
  const [following, setFollowing] = useState(false)
  const [chip, setChip] = useState(0)
  const [pend, setPend] = useState(0)
  const [giftTo, setGiftTo] = useState(null)
  const [layout, setLayout] = useState('float')
  const [layoutOpen, setLayoutOpen] = useState(false)
  const [seatSheet, setSeatSheet] = useState(null)
  const [seatMenu, setSeatMenu] = useState(null)
  const [moving, setMoving] = useState(null)
  const [gotGift, setGotGift] = useState(null)
  const [hearts, setHearts] = useState([])
  const pendRef = useRef(0)
  const st = useRef({ client: null, AgoraRTC: null, tracks: [], users: new Map(), mic: null, cam: null, dead: false, myUid: null, onStage: false, busy: false })
  const localEl = useRef(null)
  const setLocalEl = useCallback((el) => {
    localEl.current = el
    const t = st.current.cam
    if (el && t) { try { t.play(el) } catch (e) {} }
  }, [])

  const isLive = mode === 'live'
  const wantsVideo = isLive ? true : kind === 'video'
  const publishes = isLive ? (isHost || onStage) : true

  // ---------- join ----------
  useEffect(() => {
    const S = st.current
    S.dead = false
    ;(async () => {
      try {
        const { data, error } = await supabase.functions.invoke('agora-token', { body: { channel } })
        if (error || !data || !data.token) throw new Error(data && data.error ? data.error : 'token')
        const AgoraRTC = await loadSdk()
        AgoraRTC.setLogLevel(3)
        if (S.dead) return
        S.AgoraRTC = AgoraRTC
        const client = AgoraRTC.createClient({ mode: isLive ? 'live' : 'rtc', codec: 'vp8' })
        S.client = client
        if (isLive) await client.setClientRole(isHost ? 'host' : 'audience')

        const sync = () => { setRemotes(Array.from(S.users.values())); setCount(client.remoteUsers.length) }
        client.on('user-published', async (user, type) => {
          await client.subscribe(user, type)
          if (type === 'audio' && user.audioTrack) user.audioTrack.play()
          S.users.set(user.uid, user)
          sync()
          setStatus('')
        })
        client.on('user-unpublished', () => sync())
        client.on('user-left', (user) => { S.users.delete(user.uid); sync(); if (mode === 'call') setStatus('The other person left the call.') })

        await client.join(data.appId, channel, data.token, data.uid)
        S.myUid = data.uid
        if (S.dead) { client.leave(); return }

        if (isLive && isHost) supabase.rpc('live_set_uid', { code: channel, uid_: data.uid })

        if (mode === 'call' || isHost) {
          try {
            S.mic = await AgoraRTC.createMicrophoneAudioTrack()
            S.tracks.push(S.mic)
            if (wantsVideo) {
              S.cam = await AgoraRTC.createCameraVideoTrack({ encoderConfig: '480p_2' })
              S.tracks.push(S.cam)
              if (localEl.current) S.cam.play(localEl.current)
            } else setCam(false)
            await client.publish(S.tracks)
          } catch (e) {
            setErr('Please allow the microphone' + (wantsVideo ? ' and camera' : '') + ' for this site, then try again.')
            return
          }
        } else { setMic(false); setCam(false) }
        setStatus(mode === 'call' ? 'Ringing... waiting for them to join' : (isHost ? 'You are live' : 'Waiting for the host...'))
      } catch (e) {
        const m = String(e && e.message)
        const detail = String((e && (e.code || e.message)) || e).slice(0, 120)
        setErr((m === 'ended' ? 'This live has ended.' : m === 'not_allowed' ? 'You cannot join this room.' : 'Could not connect. Check your internet and try again.') + ' [' + detail + ']')
      }
    })()
    return () => {
      S.dead = true
      S.tracks.forEach((t) => { try { t.stop(); t.close() } catch (e) {} })
      try { S.client && S.client.leave() } catch (e) {}
      S.tracks = []; S.users.clear()
    }
  }, [channel])

  // ---------- guest boxes: poll who is asking / on stage ----------
  useEffect(() => {
    if (!isLive) return
    let alive = true
    supabase.auth.getUser().then(({ data }) => { if (alive && data && data.user) setMyId(data.user.id) })
    async function poll() {
      const [{ data: room }, { data: rows }] = await Promise.all([
        supabase.from('live_rooms').select('host_uid,layout').eq('room_code', channel).maybeSingle(),
        supabase.from('live_guests').select('user_id,status,agora_uid,seat').eq('room_code', channel).in('status', ['requested', 'invited', 'accepted']),
      ])
      if (!alive) return
      if (room) { setHostUid(room.host_uid); if (room.layout && !isHost) setLayout(room.layout) }
      const ids = (rows || []).map((r) => r.user_id)
      let names = {}
      if (ids.length) {
        const { data: ps } = await supabase.from('match_profiles').select('user_id,display_name,photo_url').in('user_id', ids)
        for (const p of ps || []) names[p.user_id] = p
      }
      if (!alive) return
      setGuests((rows || []).map((r) => ({ ...r, name: names[r.user_id] ? names[r.user_id].display_name : 'Member' })))
    }
    poll()
    const t = setInterval(poll, 3000)
    return () => { alive = false; clearInterval(t) }
  }, [channel])

  // likes bar + rankings
  useEffect(() => {
    if (!isLive) return
    let alive = true
    const go = async () => {
      const { data } = await supabase.rpc('live_room_stats', { code: channel })
      if (alive && data) { setStats(data); setPend(0) }
    }
    go()
    const t = setInterval(go, 5000)
    const c = setInterval(() => setChip((x) => x + 1), 3000)
    return () => { alive = false; clearInterval(t); clearInterval(c) }
  }, [channel])

  // host profile + follow state
  useEffect(() => {
    if (!isLive) return
    const hid = isHost ? myId : hostId
    if (!hid) return
    supabase.from('match_profiles').select('display_name,photo_url').eq('user_id', hid).maybeSingle().then(({ data }) => { if (data) setProf(data) })
    if (!isHost && myId) supabase.from('follows').select('followee').eq('follower', myId).eq('followee', hid).maybeSingle().then(({ data }) => setFollowing(!!data))
  }, [myId, hostId])

  // send likes in small batches
  useEffect(() => {
    if (!isLive) return
    const flush = () => {
      const n = pendRef.current
      if (n > 0) { pendRef.current = 0; supabase.rpc('live_like', { code: channel, n }) }
    }
    const t = setInterval(flush, 2000)
    return () => { clearInterval(t); flush() }
  }, [channel])

  function like() {
    pendRef.current += 1
    setPend((x) => x + 1)
    const id = Date.now() + Math.random()
    setHearts((a) => [...a.slice(-12), { id, x: Math.round(Math.random() * 40) }])
    setTimeout(() => setHearts((a) => a.filter((h) => h.id !== id)), 1600)
  }

  async function toggleFollow() {
    const hid = isHost ? myId : hostId
    if (!hid || !myId) return
    if (following) { setFollowing(false); await supabase.from('follows').delete().eq('follower', myId).eq('followee', hid) }
    else { setFollowing(true); await supabase.from('follows').insert({ follower: myId, followee: hid }) }
  }

  // gifts I receive: show a banner
  useEffect(() => {
    if (!isLive || !myId) return
    let alive = true
    const since = new Date().toISOString()
    const seen = new Set()
    const t = setInterval(async () => {
      const { data } = await supabase.from('gift_log').select('id,from_user,gift_id').eq('to_user', myId).gt('created_at', since).order('created_at', { ascending: false }).limit(3)
      const row = (data || []).find((x) => !seen.has(x.id))
      if (!row || !alive) return
      seen.add(row.id)
      const [{ data: g }, { data: p }] = await Promise.all([
        supabase.from('gifts').select('emoji,name').eq('id', row.gift_id).maybeSingle(),
        supabase.from('match_profiles').select('display_name').eq('user_id', row.from_user).maybeSingle(),
      ])
      if (!alive) return
      setGotGift((g ? g.emoji + ' ' + g.name : '\u{1F381} Gift') + ' from ' + (p ? p.display_name : 'a viewer'))
      setTimeout(() => setGotGift(null), 5000)
    }, 4000)
    return () => { alive = false; clearInterval(t) }
  }, [myId, channel])

  const mine = guests.find((g) => myId && g.user_id === myId)

  // accepted -> go on camera; removed -> back to audience
  useEffect(() => {
    if (!isLive || isHost || !myId) return
    const S = st.current
    if (mine && mine.status === 'accepted' && !S.onStage && !S.busy) goOnStage()
    if (!mine && S.onStage && !S.busy) leaveStage(false)
  }, [mine && mine.status, myId, guests.length])

  async function goOnStage() {
    const S = st.current
    if (!S.client || !S.AgoraRTC || S.myUid == null) return
    S.busy = true
    try {
      const { data, error } = await supabase.functions.invoke('agora-token', { body: { channel, uid: S.myUid } })
      if (error || !data || data.role !== 'host') throw new Error('role')
      await S.client.renewToken(data.token)
      await S.client.setClientRole('host')
      S.mic = await S.AgoraRTC.createMicrophoneAudioTrack()
      S.cam = await S.AgoraRTC.createCameraVideoTrack({ encoderConfig: '480p_2' })
      S.tracks = [S.mic, S.cam]
      await S.client.publish(S.tracks)
      S.onStage = true
      setOnStage(true); setMic(true); setCam(true)
      if (localEl.current) S.cam.play(localEl.current)
      supabase.rpc('live_set_uid', { code: channel, uid_: S.myUid })
      setNote('You are on stage!')
    } catch (e) {
      setNote('Could not go on camera. Allow the camera and microphone, then ask again.')
      supabase.rpc('live_guest_respond', { code: channel, ok: false })
    }
    S.busy = false
  }

  async function leaveStage(tell = true) {
    const S = st.current
    S.busy = true
    try {
      if (S.client && S.tracks.length) await S.client.unpublish(S.tracks)
      S.tracks.forEach((t) => { try { t.stop(); t.close() } catch (e) {} })
      S.tracks = []; S.mic = null; S.cam = null
      if (S.client) await S.client.setClientRole('audience')
    } catch (e) {}
    S.onStage = false
    setOnStage(false)
    S.busy = false
    if (tell) await supabase.rpc('live_guest_respond', { code: channel, ok: false })
  }

  // ---------- actions ----------
  async function ask() {
    setNote('')
    const { error } = await supabase.rpc('live_request_join', { code: channel })
    setNote(error ? 'Could not send your request.' : 'Request sent. Wait for the host to accept.')
  }
  async function cancelAsk() { await supabase.rpc('live_guest_respond', { code: channel, ok: false }); setNote('') }
  async function reply(ok) {
    const { error } = await supabase.rpc('live_guest_respond', { code: channel, ok })
    if (error) setNote(String(error.message || '').includes('full') ? 'The stage is full.' : 'Please try again.')
  }
  async function hostSet(who, s) {
    const { error } = await supabase.rpc('live_host_set', { code: channel, who, new_status: s })
    if (error) setNote(String(error.message || '').includes('full') ? 'The stage is full (9 guests).' : 'Please try again.')
    else setGuests((a) => (s === 'removed' ? a.filter((g) => g.user_id !== who) : a.map((g) => (g.user_id === who ? { ...g, status: s } : g))))
  }
  async function search(v) {
    setQ(v)
    if (v.trim().length < 2) { setFound([]); return }
    const { data } = await supabase.from('match_profiles').select('user_id,display_name').ilike('display_name', '%' + v.trim() + '%').limit(6)
    setFound((data || []).filter((p) => p.user_id !== myId))
  }

  function toggleMic() { const t = st.current.mic; if (!t) return; const on = !mic; t.setEnabled(on); setMic(on) }
  function toggleCam() { const t = st.current.cam; if (!t) return; const on = !cam; t.setEnabled(on); setCam(on) }

  // ---------- what goes where on screen ----------
  const nameOf = (uid) => { const g = guests.find((x) => x.agora_uid != null && Number(x.agora_uid) === Number(uid)); return g ? g.name : '' }
  const hostRemote = !isHost && isLive ? (remotes.find((u) => hostUid != null && Number(u.uid) === Number(hostUid)) || remotes.find((u) => u.videoTrack && !guests.some((g) => Number(g.agora_uid) === Number(u.uid)))) : null
  const otherRemotes = remotes.filter((u) => u.videoTrack && (!hostRemote || u.uid !== hostRemote.uid))
  const mainRemote = mode === 'call' ? remotes.find((u) => u.videoTrack) : hostRemote
  const thumbs = mode === 'call' ? [] : otherRemotes
  const showLocalBig = isLive && isHost
  const localThumb = (isLive && !isHost && onStage) || (mode === 'call' && wantsVideo)
  const voiceOnly = mode === 'call' && kind === 'voice'
  const requests = guests.filter((g) => g.status === 'requested')
  const onStageRows = guests.filter((g) => g.status === 'accepted')
  const invited = guests.filter((g) => g.status === 'invited')

  const giftRecipients = []
  const hid = isHost ? myId : hostId
  if (hid && !isHost) giftRecipients.push({ user_id: hid, display_name: (prof && prof.display_name) || hostName || 'Host', photo_url: prof && prof.photo_url })
  onStageRows.forEach((g) => { if (g.user_id !== myId) giftRecipients.push({ user_id: g.user_id, display_name: g.name }) })

  const chips = []
  if (stats) {
    chips.push('\u{1F525} Hourly Ranking No.' + stats.hourly_rank)
    if (stats.friends_rank) chips.push('\u{1F465} Friends No.' + stats.friends_rank)
    chips.push('\u{1F48E} League ' + stats.league + ' top ' + stats.league_top + '%')
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 90, background: '#07101f', color: '#fff', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '.8rem 1rem .4rem', display: 'flex', alignItems: 'center', gap: '.6rem' }}>
        {isLive ? (
          <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,.1)', borderRadius: 999, padding: '4px 6px 4px 4px' }}>
            {prof && prof.photo_url ? <img src={prof.photo_url} alt="" style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover', flex: 'none' }} /> : <span style={{ width: 38, height: 38, borderRadius: '50%', background: 'rgba(255,255,255,.25)', flex: 'none' }} />}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ font: '700 .95rem system-ui,sans-serif', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{(prof && prof.display_name) || hostName || 'Live'}</div>
              <div style={{ fontSize: '.78rem', opacity: .85 }}>{'\u2764\uFE0F'} {fmtN((stats ? Number(stats.likes_total) : 0) + pend)}</div>
            </div>
            {!isHost && <button type="button" onClick={toggleFollow} style={{ border: 0, borderRadius: 999, padding: '.45rem .9rem', font: '800 .85rem system-ui,sans-serif', cursor: 'pointer', background: following ? 'rgba(255,255,255,.2)' : '#fff', color: following ? '#fff' : '#101010', flex: 'none' }}>{following ? 'Following' : '\u2665 Follow'}</button>}
          </div>
        ) : (
          <b style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{(kind === 'video' ? '\u{1F4F9} ' : '\u{1F4DE} ') + (hostName || 'Call')}</b>
        )}
        {isLive && <span style={{ background: 'rgba(255,255,255,.1)', borderRadius: 999, padding: '.45rem .8rem', fontSize: '.85rem', flex: 'none' }}>{'\u{1F441}'} {fmtN(count)}</span>}
      </div>
      {isLive && chips.length > 0 && (
        <div style={{ padding: '0 1rem .6rem' }}>
          <span key={chip % chips.length} style={{ display: 'inline-block', background: 'rgba(255,255,255,.12)', borderRadius: 999, padding: '.3rem .8rem', font: '700 .82rem system-ui,sans-serif' }}>{chips[chip % chips.length]}</span>
        </div>
      )}

      <div style={{ flex: 1, position: 'relative', minHeight: 0, background: '#000' }}>
        {isLive ? (() => {
          const R = rects(layout)
          const cap = R.length - 1
          const slots = new Array(cap).fill(null)
          const sorted = onStageRows.slice().sort((x, y) => (x.seat || 99) - (y.seat || 99))
          sorted.forEach((g) => { if (g.seat && g.seat <= cap && !slots[g.seat - 1]) slots[g.seat - 1] = g })
          sorted.forEach((g) => { if (!slots.includes(g)) { const k = slots.indexOf(null); if (k >= 0) slots[k] = g } })
          const hostTile = showLocalBig ? { local: true } : { user: mainRemote && mainRemote.videoTrack ? mainRemote : null }
          const cells = [{ key: 'host', host: true, ...hostTile }]
          slots.forEach((g, k) => {
            if (!g) { cells.push({ key: 'seat' + k, empty: true, seat: k + 1 }); return }
            const mineOnStage = g.user_id === myId && onStage
            const u = mineOnStage ? null : remotes.find((x) => g.agora_uid != null && Number(x.uid) === Number(g.agora_uid) && x.videoTrack)
            cells.push({ key: 'g' + g.user_id, g, seat: k + 1, local: mineOnStage, user: u, name: g.name })
          })
          const full = R.length === 1
          function tap(c) {
            if (isHost) {
              if (moving && c.seat) { supabase.rpc('live_set_seat', { code: channel, who: moving, new_seat: c.seat }).then(() => setNote('Moved')); setMoving(null); return }
              if (c.empty) setSeatSheet(c.seat)
              else if (c.g) setSeatMenu(c.g)
              return
            }
            if (c.empty) { if (!mine && !onStage) ask(); else if (mine && mine.status === 'requested') setNote('Waiting for the host to accept...'); return }
            if (c.g) setGiftTo({ user_id: c.g.user_id, display_name: c.g.name })
            else if (c.host && hostId) setGiftTo({ user_id: hostId, display_name: (prof && prof.display_name) || hostName || 'Host' })
          }
          return cells.map((c, i) => {
            const p = R[i]
            if (!p) return null
            return (
              <div key={c.key} onClick={() => tap(c)} style={{ position: 'absolute', left: p.l + '%', top: p.t + '%', width: p.w + '%', height: p.h + '%', zIndex: i ? 2 : 1 }}>
                <div style={{ position: 'absolute', inset: full ? 0 : 2, overflow: 'hidden', background: c.empty ? 'rgba(255,255,255,.06)' : '#111', borderRadius: full ? 0 : 8, border: c.empty ? '1px dashed rgba(255,255,255,.35)' : (moving && c.g && c.g.user_id === moving ? '2px solid #ffd54a' : (c.local ? '2px solid #d9ae45' : 'none')) }}>
                  {c.empty ? (
                    <div style={{ height: '100%', display: 'grid', placeItems: 'center', alignContent: 'center', color: 'rgba(255,255,255,.6)' }}>
                      <span style={{ fontSize: '1.6rem', lineHeight: 1 }}>+</span>
                      <span style={{ fontSize: '.7rem' }}>{c.seat}</span>
                    </div>
                  ) : c.local ? <div ref={setLocalEl} style={{ width: '100%', height: '100%' }} />
                    : c.user ? <Remote user={c.user} />
                    : <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: c.host ? '3rem' : '1.6rem' }}>{c.host ? '\u{1F534}' : '\u{1F464}'}</div>}
                  {c.g && <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '.15rem .35rem', background: 'rgba(0,0,0,.55)', fontSize: '.7rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>}
                </div>
              </div>
            )
          })
        })() : (
          <>
            {mainRemote && mainRemote.videoTrack && <div style={{ position: 'absolute', inset: 0 }}><Remote key={mainRemote.uid} user={mainRemote} /></div>}
            {(voiceOnly || !(mainRemote && mainRemote.videoTrack)) && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '4rem' }}>{voiceOnly ? '\u{1F4DE}' : '\u{1F534}'}</div>}
            <div style={{ position: 'absolute', right: 10, top: 10, bottom: 70, display: 'flex', flexDirection: 'column', gap: 8, zIndex: 2, pointerEvents: 'none' }}>
              {localThumb && <div ref={setLocalEl} style={{ width: 96, height: 128, borderRadius: 14, overflow: 'hidden', background: '#111', border: '2px solid #d9ae45' }} />}
            </div>
          </>
        )}

        <style>{'@keyframes atfUp{0%{transform:translateY(0) scale(.6);opacity:1}100%{transform:translateY(-220px) scale(1.3);opacity:0}}'}</style>
        {hearts.map((h) => <span key={h.id} style={{ position: 'absolute', bottom: 24, left: 'calc(50% + ' + (h.x - 20) + 'px)', fontSize: '1.8rem', animation: 'atfUp 1.6s ease-out forwards', zIndex: 3, pointerEvents: 'none' }}>{'\u2764\uFE0F'}</span>)}

        {/* invitation to a viewer */}
        {isLive && !isHost && mine && mine.status === 'invited' && (
          <div style={{ position: 'absolute', left: 12, right: 12, top: 12, zIndex: 4, background: 'rgba(7,16,31,.92)', border: '1px solid #d9ae45', borderRadius: 16, padding: '.8rem', display: 'flex', alignItems: 'center', gap: '.6rem' }}>
            <span style={{ flex: 1 }}>The host invited you to join the live.</span>
            <button type="button" style={goldPill} onClick={() => reply(true)}>Join</button>
            <button type="button" style={pill} onClick={() => reply(false)}>No</button>
          </div>
        )}

        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 14, textAlign: 'center', zIndex: 3, pointerEvents: 'none' }}>
          {err ? <span role="alert" style={{ background: 'rgba(0,0,0,.7)', color: '#ff9a9a', padding: '.5rem 1rem', borderRadius: 14, display: 'inline-block', maxWidth: '90%' }}>{err}</span>
            : note ? <span style={{ background: 'rgba(0,0,0,.7)', padding: '.4rem .9rem', borderRadius: 999, fontSize: '.9rem' }}>{note}</span>
            : status ? <span style={{ background: 'rgba(0,0,0,.6)', padding: '.4rem .9rem', borderRadius: 999, fontSize: '.9rem' }}>{status}</span> : null}
        </div>
      </div>

      <div style={{ padding: '.9rem 1rem calc(.9rem + env(safe-area-inset-bottom))', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '.8rem', flexWrap: 'wrap' }}>
        {publishes && <button type="button" aria-label="Microphone" style={{ ...round, opacity: mic ? 1 : .45 }} onClick={toggleMic}>{mic ? '\u{1F3A4}' : '\u{1F507}'}</button>}
        {publishes && wantsVideo && <button type="button" aria-label="Camera" style={{ ...round, opacity: cam ? 1 : .45 }} onClick={toggleCam}>{'\u{1F4F7}'}</button>}
        {isLive && isHost && (
          <button type="button" style={{ ...goldPill, position: 'relative' }} onClick={() => setPanel(true)}>
            {'\u{1F465}'} Guests{requests.length ? <span style={{ position: 'absolute', top: -6, right: -6, background: '#e53935', color: '#fff', borderRadius: 999, fontSize: '.7rem', padding: '.05rem .4rem' }}>{requests.length}</span> : null}
          </button>
        )}
        {isLive && isHost && <button type="button" aria-label="Layout" style={round} onClick={() => setLayoutOpen(true)}>{'\u25A6'}</button>}
        {isLive && !isHost && !onStage && !mine && <button type="button" style={goldPill} onClick={ask}>{'\u270B'} Join</button>}
        {isLive && !isHost && !onStage && mine && mine.status === 'requested' && <button type="button" style={pill} onClick={cancelAsk}>Waiting... (cancel)</button>}
        {isLive && !isHost && onStage && <button type="button" style={pill} onClick={() => leaveStage(true)}>Leave stage</button>}
        {isLive && <button type="button" aria-label="Like" style={{ ...round, color: '#ff4d6d' }} onClick={like}>{'\u2764\uFE0F'}</button>}
        {isLive && (isHost ? onStageRows.length > 0 : !!hostId) && <button type="button" aria-label="Gift" style={round} onClick={() => setGiftTo(isHost ? { user_id: onStageRows[0].user_id, display_name: onStageRows[0].name } : { user_id: hostId, display_name: (prof && prof.display_name) || hostName || 'Host' })}>{'\u{1F381}'}</button>}
        <button type="button" aria-label="Leave" style={{ ...round, background: '#d93636', borderColor: '#d93636' }} onClick={onClose}>{'\u{2716}'}</button>
      </div>

      {layoutOpen && (
        <div onClick={() => setLayoutOpen(false)} style={{ position: 'absolute', inset: 0, zIndex: 25, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', background: '#1c1c20', borderRadius: '22px 22px 0 0', padding: '1rem', display: 'grid', gap: '.8rem' }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <b style={{ flex: 1, textAlign: 'center', fontSize: '1.2rem' }}>Layout</b>
              <button type="button" style={pill} onClick={() => setLayoutOpen(false)}>{'\u00D7'}</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '.7rem' }}>
              {LAYOUTS.map(([id, name]) => (
                <button key={id} type="button" onClick={async () => { setLayout(id); setLayoutOpen(false); const { error } = await supabase.rpc('live_set_layout', { code: channel, l: id }); if (error) setNote('Layout changed for you only: ' + String(error.message || error.code || '').slice(0, 80)) }} style={{ border: 0, background: 'transparent', color: '#fff', cursor: 'pointer', display: 'grid', gap: 6, justifyItems: 'center', font: '500 .78rem system-ui,sans-serif' }}>
                  <span style={{ position: 'relative', width: 66, height: 86, borderRadius: 14, background: '#2a2a30', border: layout === id ? '2px solid #fff' : '2px solid transparent', display: 'block' }}>
                    <span style={{ position: 'absolute', inset: 8, display: 'block' }}>
                      {rects(id).map((p, i) => <span key={i} style={{ position: 'absolute', left: p.l + '%', top: p.t + '%', width: p.w + '%', height: p.h + '%', boxSizing: 'border-box', border: '1.5px solid #2a2a30', borderRadius: 4, background: i === 0 ? '#5a5a64' : '#4a4a54' }} />)}
                    </span>
                  </span>
                  {layout === id ? <span onClick={(e) => { e.stopPropagation(); setLayoutOpen(false); setPanel(true) }} style={{ background: '#2a2a30', borderRadius: 999, padding: '.2rem .7rem', fontSize: '.85rem' }}>{'\u{1F465}'} {onStageRows.length} {'\u203A'}</span> : name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {isHost && seatMenu && (
        <div onClick={() => setSeatMenu(null)} style={{ position: 'absolute', inset: 0, zIndex: 26, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', background: '#1c1c20', borderRadius: '22px 22px 0 0', padding: '1rem', display: 'grid', gap: '.6rem' }}>
            <b style={{ textAlign: 'center' }}>{seatMenu.name}</b>
            <button type="button" style={goldPill} onClick={() => { setMoving(seatMenu.user_id); setNote('Tap the box where you want ' + seatMenu.name); setSeatMenu(null) }}>Move to another box</button>
            <button type="button" style={pill} onClick={() => { setGiftTo({ user_id: seatMenu.user_id, display_name: seatMenu.name }); setSeatMenu(null) }}>{'\u{1F381}'} Send a gift</button>
            <button type="button" style={{ ...pill, color: '#ff8a8a' }} onClick={() => { hostSet(seatMenu.user_id, 'removed'); setSeatMenu(null) }}>Remove from live</button>
            <button type="button" style={pill} onClick={() => setSeatMenu(null)}>Close</button>
          </div>
        </div>
      )}
      {isHost && seatSheet && (
        <div onClick={() => setSeatSheet(null)} style={{ position: 'absolute', inset: 0, zIndex: 26, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxHeight: '70%', overflowY: 'auto', background: '#1c1c20', borderRadius: '22px 22px 0 0', padding: '1rem', display: 'grid', gap: '.7rem' }}>
            <div style={{ display: 'flex', alignItems: 'center' }}><b style={{ flex: 1 }}>Box {seatSheet}</b><button type="button" style={pill} onClick={() => setSeatSheet(null)}>Close</button></div>
            <b style={{ fontSize: '.9rem' }}>Asking to join ({requests.length})</b>
            {requests.length === 0 && <span style={{ opacity: .6 }}>Nobody is asking yet. Viewers tap a box or the Join button.</span>}
            {requests.map((g) => (
              <div key={g.user_id} style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                <span style={{ flex: 1 }}>{g.name}</span>
                <button type="button" style={goldPill} onClick={async () => { await hostSet(g.user_id, 'accepted'); await supabase.rpc('live_set_seat', { code: channel, who: g.user_id, new_seat: seatSheet }); setSeatSheet(null) }}>Put here</button>
              </div>
            ))}
            {onStageRows.length > 0 && <b style={{ fontSize: '.9rem' }}>On stage</b>}
            {onStageRows.map((g) => (
              <div key={g.user_id} style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                <span style={{ flex: 1 }}>{g.name}</span>
                <button type="button" style={pill} onClick={async () => { await supabase.rpc('live_set_seat', { code: channel, who: g.user_id, new_seat: seatSheet }); setSeatSheet(null) }}>Move here</button>
              </div>
            ))}
            <b style={{ fontSize: '.9rem' }}>Invite a member</b>
            <input value={q} onChange={(e) => search(e.target.value)} placeholder="Type a name..." style={{ font: '500 1rem system-ui,sans-serif', padding: '.7rem 1rem', borderRadius: 14, border: '1px solid rgba(255,255,255,.3)', background: '#07101f', color: '#fff' }} />
            {found.map((p) => (
              <div key={p.user_id} style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                <span style={{ flex: 1 }}>{p.display_name}</span>
                <button type="button" style={goldPill} onClick={() => { hostSet(p.user_id, 'invited'); setNote('Invitation sent to ' + p.display_name); setQ(''); setFound([]); setSeatSheet(null) }}>Invite</button>
              </div>
            ))}
          </div>
        </div>
      )}
      {gotGift && <div style={{ position: 'absolute', left: 12, right: 12, top: 120, zIndex: 30, textAlign: 'center', background: 'linear-gradient(90deg,#ff7aa8,#ffb347)', color: '#101010', fontWeight: 800, borderRadius: 999, padding: '.6rem 1rem' }}>{gotGift}</div>}
      {giftTo && (
        <GiftSheet recipients={giftRecipients} initial={giftTo} onClose={() => setGiftTo(null)} />
      )}

      {/* host panel */}
      {panel && (
        <div onClick={() => setPanel(false)} style={{ position: 'absolute', inset: 0, zIndex: 20, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxHeight: '75%', overflowY: 'auto', background: '#0d1b33', borderRadius: '20px 20px 0 0', padding: '1rem', display: 'grid', gap: '.8rem' }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <b style={{ flex: 1, fontSize: '1.1rem' }}>Guests on your live</b>
              <button type="button" style={pill} onClick={() => setPanel(false)}>Close</button>
            </div>
            <div style={{ opacity: .7, fontSize: '.85rem' }}>Up to 3 guests can join with their camera.</div>

            <b>Asking to join ({requests.length})</b>
            {requests.length === 0 && <span style={{ opacity: .6 }}>No requests yet.</span>}
            {requests.map((g) => (
              <div key={g.user_id} style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                <span style={{ flex: 1 }}>{g.name}</span>
                <button type="button" style={goldPill} onClick={() => hostSet(g.user_id, 'accepted')}>Accept</button>
                <button type="button" style={pill} onClick={() => hostSet(g.user_id, 'removed')}>No</button>
              </div>
            ))}

            <b>On stage ({onStageRows.length}/3)</b>
            {onStageRows.length === 0 && <span style={{ opacity: .6 }}>No guests on camera.</span>}
            {onStageRows.map((g) => (
              <div key={g.user_id} style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                <span style={{ flex: 1 }}>{g.name}</span>
                <button type="button" style={pill} onClick={() => hostSet(g.user_id, 'removed')}>Remove</button>
              </div>
            ))}
            {invited.length > 0 && <span style={{ opacity: .7 }}>Invited, waiting: {invited.map((g) => g.name).join(', ')}</span>}

            <b>Invite a member</b>
            <input value={q} onChange={(e) => search(e.target.value)} placeholder="Type a name..." style={{ font: '500 1rem system-ui,sans-serif', padding: '.7rem 1rem', borderRadius: 14, border: '1px solid rgba(255,255,255,.3)', background: '#07101f', color: '#fff' }} />
            {found.map((p) => (
              <div key={p.user_id} style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                <span style={{ flex: 1 }}>{p.display_name}</span>
                <button type="button" style={goldPill} onClick={() => { hostSet(p.user_id, 'invited'); setNote('Invitation sent to ' + p.display_name); setQ(''); setFound([]) }}>Invite</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
