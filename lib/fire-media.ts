import { useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import { mediaDevices, MediaStream, RTCIceCandidate, RTCPeerConnection, RTCSessionDescription } from 'react-native-webrtc';
import InCallManager from 'react-native-incall-manager';
import { supabase } from './supabase';
import { UPLOAD_TICKET_URL } from './uploadConfig';

/**
 * Live cameras for Fire, speaking exactly the same language as the web app
 * (fire_members + fire_signals tables), so a phone and a browser can battle
 * each other. Same rules as src/hooks/use-fire-media.ts on the web.
 */
type DescriptionInit = { type: 'offer' | 'answer' | 'pranswer' | 'rollback'; sdp: string };
type CandidateInit = { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null };
type Signal = { description?: DescriptionInit; candidate?: CandidateInit };
type Member = { user_id: string; role: string };

type IceServer = { urls: string | string[]; username?: string; credential?: string };
const STUN: IceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
const RELAY_URL = UPLOAD_TICKET_URL ? UPLOAD_TICKET_URL.replace(/imagekit-auth$/, 'turn-credentials') : '';
let relay: { servers: IceServer[]; until: number } | null = null;

/**
 * Relay (TURN) passes let two phones connect even on mobile data, where they
 * usually can't reach each other directly. Kept for a few hours; if the relay
 * isn't set up we still try a direct connection.
 */
async function iceServers(): Promise<IceServer[]> {
  if (relay && relay.until > Date.now()) return [...STUN, ...relay.servers];
  try {
    const session = (await supabase?.auth.getSession())?.data.session;
    if (!RELAY_URL || !session) return STUN;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(RELAY_URL, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }, body: '{}', signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return STUN;
    const data = (await res.json()) as { iceServers?: IceServer[]; ttl?: number };
    const servers = (data.iceServers ?? []).filter((x) => x && x.urls);
    if (!servers.length) return STUN;
    relay = { servers, until: Date.now() + Math.max(600, (data.ttl ?? 3600) - 600) * 1000 };
    return [...STUN, ...servers];
  } catch { return STUN; }
}

export type PeerState = 'connecting' | 'connected' | 'reconnecting' | 'failed';

export function shouldOffer(from: Member, to: Member) {
  if (from.role === 'viewer') return false;
  if (to.role === 'viewer') return true;
  if (from.role === 'host' && to.role === 'guest') return true;
  // Two guests in a group room: exactly one of them starts, so they see each other too.
  return from.role === 'guest' && to.role === 'guest' && from.user_id < to.user_id;
}

async function askCameraAndMic() {
  if (Platform.OS !== 'android') return true;
  const result = await PermissionsAndroid.requestMultiple([PermissionsAndroid.PERMISSIONS.CAMERA, PermissionsAndroid.PERMISSIONS.RECORD_AUDIO]);
  return result[PermissionsAndroid.PERMISSIONS.CAMERA] === 'granted' && result[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === 'granted';
}

export function useFireMedia(id: string, me: string | undefined, viewer: boolean, enabled: boolean) {
  const [streams, setStreams] = useState<Record<string, MediaStream>>({});
  const [error, setError] = useState('');
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(true);
  const [sound, setSoundState] = useState(true);
  const local = useRef<MediaStream | null>(null);
  const peers = useRef(new Map<string, RTCPeerConnection>());
  const remote = useRef(new Map<string, MediaStream>());
  const soundRef = useRef(true);
  const [peerStates, setPeerStates] = useState<Record<string, PeerState>>({});

  useEffect(() => {
    if (!me || !enabled || !supabase) return;
    const client = supabase;
    const ownId = me;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let ice: IceServer[] = STUN;
    let members: Member[] = [];
    const candidates = new Map<string, CandidateInit[]>();
    const stuckSince = new Map<string, number>();
    const offeredAt = new Map<string, number>();
    setError(''); setStreams({}); setPeerStates({});
    try { InCallManager.start({ media: 'video' }); InCallManager.setKeepScreenOn(true); InCallManager.setForceSpeakerphoneOn(true); } catch { /* speaker routing is optional */ }

    const markPeer = (uid: string, state: PeerState | null) => setPeerStates((old) => {
      if (state === null) { const next = { ...old }; delete next[uid]; return next; }
      return old[uid] === state ? old : { ...old, [uid]: state };
    });

    const send = async (recipient: string, payload: Signal) => {
      if (cancelled) return;
      const { error: failure } = await client.from('fire_signals').insert({ room_id: id, sender_id: ownId, recipient_id: recipient, payload: JSON.parse(JSON.stringify(payload)) });
      if (failure && !cancelled) setError('Weak internet. Still trying to connect…');
    };

    const dropPeer = (uid: string) => {
      try { peers.current.get(uid)?.close(); } catch { /* already closed */ }
      peers.current.delete(uid); candidates.delete(uid); remote.current.delete(uid); stuckSince.delete(uid); offeredAt.delete(uid);
      setStreams((old) => { const next = { ...old }; delete next[uid]; return next; });
    };

    const connect = (uid: string) => {
      const existing = peers.current.get(uid);
      if (existing) return existing;
      const pc = new RTCPeerConnection({ iceServers: ice, iceCandidatePoolSize: 2, bundlePolicy: 'max-bundle' } as never);
      peers.current.set(uid, pc);
      markPeer(uid, 'connecting');
      const mine = local.current;
      if (mine) mine.getTracks().forEach((track) => pc.addTrack(track, mine));
      const events = pc as unknown as { addEventListener: (name: string, fn: (event: any) => void) => void };
      events.addEventListener('icecandidate', (event) => {
        if (event.candidate && peers.current.get(uid) === pc) void send(uid, { candidate: event.candidate.toJSON() as CandidateInit });
      });
      events.addEventListener('track', (event) => {
        const stream: MediaStream | undefined = event.streams?.[0];
        if (!stream || cancelled || peers.current.get(uid) !== pc) return;
        stream.getAudioTracks().forEach((track) => { track.enabled = soundRef.current; });
        remote.current.set(uid, stream);
        // New object each time so the screen redraws when the camera arrives after the sound.
        setStreams((old) => ({ ...old, [uid]: stream }));
        try { InCallManager.setForceSpeakerphoneOn(true); } catch { /* optional */ }
      });
      events.addEventListener('connectionstatechange', () => {
        if (cancelled || peers.current.get(uid) !== pc) return;
        const state = pc.connectionState;
        if (state === 'connected') { stuckSince.delete(uid); markPeer(uid, 'connected'); setError(''); }
        else if (state === 'disconnected') { if (!stuckSince.has(uid)) stuckSince.set(uid, Date.now()); markPeer(uid, 'reconnecting'); }
        else if (state === 'failed') { stuckSince.set(uid, 0); markPeer(uid, 'reconnecting'); }
      });
      return pc;
    };

    const offer = async (uid: string) => {
      const pc = connect(uid);
      offeredAt.set(uid, Date.now());
      const description = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true } as never);
      await pc.setLocalDescription(description);
      if (pc.localDescription) await send(uid, { description: pc.localDescription.toJSON() as DescriptionInit });
    };

    const handle = async (senderId: string, signal: Signal) => {
      if (signal.description) {
        const type = signal.description.type;
        let pc = peers.current.get(senderId);
        // A fresh offer means they started over (rejoined or reconnecting): start over too.
        if (type === 'offer' && pc && (pc.remoteDescription || pc.signalingState !== 'stable')) { dropPeer(senderId); pc = undefined; }
        if (type === 'answer' && (!pc || pc.signalingState !== 'have-local-offer')) return; // late or duplicate answer
        pc = pc ?? connect(senderId);
        await pc.setRemoteDescription(new RTCSessionDescription(signal.description));
        for (const c of candidates.get(senderId) ?? []) { try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch { /* stale */ } }
        candidates.delete(senderId);
        if (type === 'offer') {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (pc.localDescription) await send(senderId, { description: pc.localDescription.toJSON() as DescriptionInit });
        }
      } else if (signal.candidate) {
        const pc = peers.current.get(senderId);
        if (pc?.remoteDescription) { try { await pc.addIceCandidate(new RTCIceCandidate(signal.candidate)); } catch { /* stale */ } }
        else candidates.set(senderId, [...(candidates.get(senderId) ?? []), signal.candidate].slice(-60));
      }
    };

    const poll = async () => {
      let busyAgain = false;
      try {
        const { data, error: failure } = await client.from('fire_members').select('user_id,role').eq('room_id', id).gt('heartbeat_at', new Date(Date.now() - 45_000).toISOString());
        if (cancelled) return;
        if (failure) throw failure;
        members = (data ?? []) as Member[];
        const own = members.find((member) => member.user_id === ownId);
        if (!own) { setError('This live ended. Leave and join again.'); }
        else {
          for (const uid of Array.from(peers.current.keys())) {
            if (!members.some((member) => member.user_id === uid)) { dropPeer(uid); markPeer(uid, null); }
          }
          for (const member of members) {
            const uid = member.user_id;
            if (uid === ownId || !shouldOffer(own, member)) continue;
            const pc = peers.current.get(uid);
            const stuck = stuckSince.get(uid);
            const waitedTooLong = pc && (pc.connectionState === 'new' || pc.connectionState === 'connecting') && Date.now() - (offeredAt.get(uid) ?? 0) > 20_000;
            // Start over when the line dropped (after 6 s), failed, or never answered in 20 s.
            if (pc && ((stuck !== undefined && Date.now() - stuck > 6000) || waitedTooLong)) { dropPeer(uid); markPeer(uid, 'reconnecting'); }
            if (!peers.current.has(uid)) { try { await offer(uid); } catch { dropPeer(uid); } busyAgain = true; }
          }
        }
        const { data: inbox, error: inboxError } = await client.from('fire_signals').select('id,sender_id,payload').eq('room_id', id).eq('recipient_id', ownId).order('id').limit(100);
        if (inboxError) throw inboxError;
        const done: Array<string | number> = [];
        for (const row of inbox ?? []) {
          if (cancelled) return;
          done.push(row.id as string | number);
          if (!members.some((member) => member.user_id === row.sender_id)) continue;
          // One bad message must never block the rest.
          try { await handle(row.sender_id as string, row.payload as Signal); } catch { /* skip it */ }
          busyAgain = true;
        }
        if (done.length) await client.from('fire_signals').delete().in('id', done);
      } catch {
        if (!cancelled) setError('Weak internet. Still trying to connect…');
        busyAgain = false;
      }
      // Check quickly while connecting, slower once everyone is on.
      const settled = Array.from(peers.current.values()).every((pc) => pc.connectionState === 'connected');
      if (!cancelled) timer = setTimeout(() => void poll(), busyAgain || !settled ? 600 : 1500);
    };

    const start = async () => {
      // Old messages from an earlier visit would confuse the new connection.
      await client.from('fire_signals').delete().eq('room_id', id).eq('recipient_id', ownId).then(() => undefined, () => undefined);
      ice = await iceServers();
      if (cancelled) return;
      try {
        if (!viewer) {
          if (!(await askCameraAndMic())) { setError('Allow camera and microphone for Streamy in your phone settings, then rejoin.'); }
          else {
            const media = await mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } as never,
              video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 960 }, frameRate: { ideal: 24, max: 30 } } as never,
            });
            if (cancelled) { media.getTracks().forEach((track) => track.stop()); return; }
            local.current = media; setMic(true); setCamera(true); setStreams({ [ownId]: media });
          }
        }
      } catch {
        if (!cancelled) setError('Couldn’t open the camera. Close other camera apps and rejoin.');
      }
      void client.rpc('heartbeat_fire', { _room: id });
      heartbeat = setInterval(() => {
        void client.rpc('heartbeat_fire', { _room: id }).then(({ error: failure }) => { if (failure && !cancelled) setError('Weak internet. Still trying to connect…'); });
      }, 10_000);
      void poll();
    };
    void start();

    return () => {
      cancelled = true; clearTimeout(timer); clearInterval(heartbeat);
      peers.current.forEach((pc) => { try { pc.close(); } catch { /* closed */ } }); peers.current.clear(); remote.current.clear();
      local.current?.getTracks().forEach((track) => track.stop()); local.current = null;
      try { InCallManager.setKeepScreenOn(false); InCallManager.stop(); } catch { /* optional */ }
    };
  }, [id, me, viewer, enabled]);

  const flip = () => {
    const track = local.current?.getVideoTracks()[0] as unknown as { _switchCamera?: () => void } | undefined;
    try { track?._switchCamera?.(); } catch { setError('Couldn’t switch cameras. Your current camera is still on.'); }
  };
  const setSound = (on: boolean) => {
    soundRef.current = on; setSoundState(on);
    remote.current.forEach((stream) => stream.getAudioTracks().forEach((track) => { track.enabled = on; }));
  };

  return {
    streams, error, mic, camera, sound, flip, setSound, peerStates,
    toggleMic: () => { local.current?.getAudioTracks().forEach((track) => { track.enabled = !mic; }); setMic(!mic); },
    toggleCamera: () => { local.current?.getVideoTracks().forEach((track) => { track.enabled = !camera; }); setCamera(!camera); },
  };
}
