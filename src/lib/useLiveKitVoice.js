import { useEffect, useRef, useState, useCallback } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { supabase } from './supabase.js';

export function useLiveKitVoice(roomId, profile, onToast) {
  const roomRef = useRef(null);
  const audioElsRef = useRef([]);
  const speakerMutedRef = useRef(false);

  const [isConnected, setIsConnected] = useState(false);
  const [activeSpeakerIds, setActiveSpeakerIds] = useState([]);

  const cleanupAudioElements = useCallback(() => {
    audioElsRef.current.forEach((el) => el.remove());
    audioElsRef.current = [];
  }, []);

  useEffect(() => {
    if (!roomId || !profile?.id) {
      setIsConnected(false);
      setActiveSpeakerIds([]);
      return;
    }

    let cancelled = false;
    const lkRoom = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = lkRoom;

    const handleTrackSubscribed = (track) => {
      if (track.kind === Track.Kind.Audio) {
        const audioEl = track.attach();
        audioEl.autoplay = true;
        audioEl.muted = speakerMutedRef.current;
        document.body.appendChild(audioEl);
        audioElsRef.current.push(audioEl);
      }
    };

    const handleTrackUnsubscribed = (track) => {
      if (track.kind === Track.Kind.Audio) {
        track.detach().forEach((el) => {
          el.remove();
          audioElsRef.current = audioElsRef.current.filter((item) => item !== el);
        });
      }
    };

    const handleActiveSpeakers = (speakers) => {
      setActiveSpeakerIds(speakers.map((s) => s.identity));
    };

    const handleDisconnected = () => {
      setIsConnected(false);
      setActiveSpeakerIds([]);
      cleanupAudioElements();
    };

    lkRoom.on(RoomEvent.TrackSubscribed, handleTrackSubscribed);
    lkRoom.on(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed);
    lkRoom.on(RoomEvent.ActiveSpeakersChanged, handleActiveSpeakers);
    lkRoom.on(RoomEvent.Disconnected, handleDisconnected);

    async function connectVoice() {
      try {
        const { data, error } = await supabase.functions.invoke('livekit-token', {
          body: {
            roomId,
            displayName: profile.display_name || profile.username || 'LUNA Player',
          },
        });

        if (error || !data?.token || !data?.wsUrl) {
          throw new Error(error?.message || data?.error || 'Could not get voice token');
        }
        if (cancelled) return;

        await lkRoom.connect(data.wsUrl, data.token);
        if (cancelled) {
          await lkRoom.disconnect();
          return;
        }
        setIsConnected(true);
      } catch (err) {
        if (!cancelled) {
          console.error('LiveKit connect error:', err);
          onToast?.(`Voice audio failed: ${err.message}`);
        }
      }
    }

    connectVoice();

    return () => {
      cancelled = true;
      lkRoom.off(RoomEvent.TrackSubscribed, handleTrackSubscribed);
      lkRoom.off(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed);
      lkRoom.off(RoomEvent.ActiveSpeakersChanged, handleActiveSpeakers);
      lkRoom.off(RoomEvent.Disconnected, handleDisconnected);
      lkRoom.disconnect();
      roomRef.current = null;
      cleanupAudioElements();
      setIsConnected(false);
      setActiveSpeakerIds([]);
    };
  }, [roomId, profile?.id, profile?.display_name, profile?.username, cleanupAudioElements, onToast]);

  const setMicEnabled = useCallback(async (enabled) => {
    const lkRoom = roomRef.current;
    if (!lkRoom) return;
    try {
      await lkRoom.startAudio();
      await lkRoom.localParticipant.setMicrophoneEnabled(Boolean(enabled));
    } catch (err) {
      console.error('Mic toggle error:', err);
      onToast?.('Allow microphone permission in your browser to speak');
    }
  }, [onToast]);

  const setSpeakerMuted = useCallback((muted) => {
    speakerMutedRef.current = Boolean(muted);
    audioElsRef.current.forEach((el) => {
      el.muted = speakerMutedRef.current;
    });
  }, []);

  return { isConnected, activeSpeakerIds, setMicEnabled, setSpeakerMuted };
}
