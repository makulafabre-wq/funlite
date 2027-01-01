import { useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import { mediaDevices, MediaStream, RTCIceCandidate, RTCPeerConnection, RTCSessionDescription } from 'react-native-webrtc';
import InCallManager from 'react-native-incall-manager';
import { supabase } from './supabase';

/**
 * Live cameras for Fire, speaking exactly the same language as the web app
 * (fire_members + fire_signals tables), so a phone and a browser can battle
 * each other. Same rules as src/hooks/use-fire-media.ts on the web.
 */
type DescriptionInit = { type: 'offer' | 'answer' | 'pranswer' | 'rollback'; sdp: string };
type CandidateInit = { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null };
type Signal = { description?: DescriptionInit; candidate?: CandidateInit };
type Member = { user_id: string; role: string };

const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

export function shouldOffer(from: Member, to: Member) {
  return from.role !== 'viewer' && (to.role === 'viewer' || (from.role === 'host' && to.role === 'guest'));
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

  useEffect(() => {
    if (!me || !enabled || !supabase) return;
    const client = supabase;
    const ownId = me;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const candidates = new Map<string, CandidateInit[]>();
    setError(''); setStreams({});
    try { InCallManager.start({ media: 'video' }); InCallManager.setForceSpeakerphoneOn(true); } catch { /* speaker routing is optional */ }

    const send = async (recipient: string, payload: Signal) => {
      if (cancelled) return;
      const { error: failure } = await client.from('fire_signals').insert({ room_id: id, sender_id: ownId, recipient_id: recipient, payload: JSON.parse(JSON.stringify(payload)) });
      if (failure && !cancelled) setError('Connection interrupted. Check your internet and rejoin.');
    };

    const dropPeer = (uid: string) => {
      peers.current.get(uid)?.close();
      peers.current.delete(uid); candidates.delete(uid); remote.current.delete(uid);
      setStreams((old) => { const next = { ...old }; delete next[uid]; return next; });
    };

    const connect = (uid: string) => {
      const existing = peers.current.get(uid);
      if (existing) return existing;
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      peers.current.set(uid, pc);
      local.current?.getTracks().forEach((track) => { if (local.current) pc.addTrack(track, local.current); });
      const events = pc as unknown as { addEventListener: (name: string, fn: (event: any) => void) => void };
      events.addEventListener('icecandidate', (event) => {
        if (event.candidate) void send(uid, { candidate: event.candidate.toJSON() as CandidateInit });
      });
      events.addEventListener('track', (event) => {
        const stream: MediaStream | undefined = event.streams?.[0];
        if (!stream || cancelled) return;
        stream.getAudioTracks().forEach((track) => { track.enabled = soundRef.current; });
        remote.current.set(uid, stream);
        setStreams((old) => ({ ...old, [uid]: stream }));
      });
      events.addEventListener('connectionstatechange', () => {
        if (!cancelled && pc.connectionState === 'failed') setError('Camera connection failed on this network. Try Wi-Fi or rejoin.');
      });
      return pc;
    };

    const poll = async () => {
      try {
        const { data, error: failure } = await client.from('fire_members').select('user_id,role').eq('room_id', id).gt('heartbeat_at', new Date(Date.now() - 45_000).toISOString());
        if (cancelled) return;
        if (failure) throw failure;
        const members = (data ?? []) as Member[];
        const own = members.find((member) => member.user_id === ownId);
        if (!own) { setError('This live session ended. Leave and join again.'); return; }
        for (const uid of Array.from(peers.current.keys())) {
          if (!members.some((member) => member.user_id === uid)) dropPeer(uid);
        }
        for (const member of members) {
          if (member.user_id === ownId || peers.current.has(member.user_id) || !shouldOffer(own, member)) continue;
          const pc = connect(member.user_id);
          const offer = await pc.createOffer({});
          await pc.setLocalDescription(offer);
          if (pc.localDescription) await send(member.user_id, { description: pc.localDescription.toJSON() as DescriptionInit });
        }
        const { data: inbox, error: inboxError } = await client.from('fire_signals').select('id,sender_id,payload').eq('room_id', id).eq('recipient_id', ownId).order('id').limit(100);
        if (inboxError) throw inboxError;
        for (const row of inbox ?? []) {
          if (cancelled) return;
          if (!members.some((member) => member.user_id === row.sender_id)) continue;
          const signal = row.payload as Signal;
          const pc = connect(row.sender_id);
          if (signal.description) {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.description));
            for (const ice of candidates.get(row.sender_id) ?? []) await pc.addIceCandidate(new RTCIceCandidate(ice));
            candidates.delete(row.sender_id);
            if (signal.description.type === 'offer') {
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (pc.localDescription) await send(row.sender_id, { description: pc.localDescription.toJSON() as DescriptionInit });
            }
          } else if (signal.candidate) {
            if (pc.remoteDescription) await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            else candidates.set(row.sender_id, [...(candidates.get(row.sender_id) ?? []), signal.candidate]);
          }
          await client.from('fire_signals').delete().eq('id', row.id);
        }
      } catch {
        if (!cancelled) setError('Could not connect live video. Leave and rejoin to retry.');
      }
      if (!cancelled) timer = setTimeout(() => void poll(), 1200);
    };

    const start = async () => {
      try {
        if (!viewer) {
          if (!(await askCameraAndMic())) { setError('Allow camera and microphone for Streamy, then rejoin.'); }
          else {
            const media = await mediaDevices.getUserMedia({ audio: true, video: { facingMode: 'user', width: 480, height: 640, frameRate: 15 } });
            if (cancelled) { media.getTracks().forEach((track) => track.stop()); return; }
            local.current = media; setMic(true); setCamera(true); setStreams({ [ownId]: media });
          }
        }
        heartbeat = setInterval(() => {
          void client.rpc('heartbeat_fire', { _room: id }).then(({ error: failure }) => { if (failure && !cancelled) setError('Your live session expired. Leave and rejoin.'); });
        }, 10_000);
        void poll();
      } catch {
        if (!cancelled) setError('Couldn’t open the camera. Close other camera apps and rejoin.');
      }
    };
    void start();

    return () => {
      cancelled = true; clearTimeout(timer); clearInterval(heartbeat);
      peers.current.forEach((pc) => pc.close()); peers.current.clear(); remote.current.clear();
      local.current?.getTracks().forEach((track) => track.stop()); local.current = null;
      try { InCallManager.stop(); } catch { /* optional */ }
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
    streams, error, mic, camera, sound, flip, setSound,
    toggleMic: () => { local.current?.getAudioTracks().forEach((track) => { track.enabled = !mic; }); setMic(!mic); },
    toggleCamera: () => { local.current?.getVideoTracks().forEach((track) => { track.enabled = !camera; }); setCamera(!camera); },
  };
}
