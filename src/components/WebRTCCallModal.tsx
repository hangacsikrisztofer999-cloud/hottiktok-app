import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, X } from 'lucide-react';
import type { ActiveCallInfo, CallPhase } from '../hooks/useMessengerRealtime';

interface WebRTCCallModalProps {
  callPhase: CallPhase;
  callInfo: ActiveCallInfo | null;
  callError: string | null;
  onClearError: () => void;
  micMuted: boolean;
  camOff: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  onAccept: () => void;
  onReject: () => void;
  onHangup: () => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
}

export const WebRTCCallModal: React.FC<WebRTCCallModalProps> = ({
  callPhase,
  callInfo,
  callError,
  onClearError,
  micMuted,
  camOff,
  localStream,
  remoteStream,
  onAccept,
  onReject,
  onHangup,
  onToggleMic,
  onToggleCam,
}) => {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (callPhase === 'connected') {
      setElapsedSec(0);
      const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
      return () => clearInterval(timer);
    }
    setElapsedSec(0);
  }, [callPhase]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, callPhase]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      void remoteAudioRef.current.play().catch(() => {});
    }
  }, [remoteStream, callPhase]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (callError && callPhase === 'idle') {
    return (
      <div className="fixed top-4 right-4 z-[140] max-w-sm rounded-2xl border border-rose-400/40 bg-[#0A1730] text-white px-4 py-3 shadow-2xl flex items-center gap-3">
        <span className="text-xs leading-snug flex-1">{callError}</span>
        <button
          type="button"
          onClick={onClearError}
          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  if (callPhase === 'idle' || !callInfo) return null;

  const isVideo = callInfo.callType === 'video';

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4">
      <div className="w-full max-w-lg rounded-3xl border border-sky-400/30 bg-[#081326] text-white shadow-2xl overflow-hidden flex flex-col">
        {isVideo && callPhase === 'connected' ? (
          <div className="relative h-80 bg-black flex items-center justify-center">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-3 right-3 w-28 h-36 rounded-2xl object-cover border-2 border-sky-400/60 shadow-lg bg-slate-900"
            />
            <div className="absolute top-3 left-3 px-3 py-1 rounded-lg bg-slate-950/70 backdrop-blur text-xs font-mono tabular-nums">
              @{callInfo.peerUsername} · {formatTimer(elapsedSec)}
            </div>
          </div>
        ) : (
          <div className="p-8 flex flex-col items-center text-center space-y-4">
            <div className="relative">
              <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-sky-400/50 bg-sky-900/50 flex items-center justify-center text-2xl font-bold">
                {callInfo.peerAvatar ? (
                  <img src={callInfo.peerAvatar} alt={callInfo.peerUsername} className="w-full h-full object-cover" />
                ) : (
                  callInfo.peerUsername[0]?.toUpperCase()
                )}
              </div>
              <span className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-sky-500 flex items-center justify-center border-2 border-[#081326]">
                {isVideo ? <Video className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}
              </span>
            </div>

            <div>
              <h3 className="font-display text-xl font-bold">@{callInfo.peerUsername}</h3>
              <p className="text-sm text-sky-300 mt-1 font-mono tabular-nums">
                {callPhase === 'incoming'
                  ? `Bejövő ${isVideo ? 'videóhívás' : 'hanghívás'}...`
                  : callPhase === 'outgoing'
                    ? 'Csengetés...'
                    : `Hívásban · ${formatTimer(elapsedSec)}`}
              </p>
            </div>
          </div>
        )}

        {/* Hidden audio sink for audio-only calls */}
        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

        <div className="px-6 py-5 bg-white/5 border-t border-white/10 flex items-center justify-center gap-4">
          {callPhase === 'incoming' ? (
            <>
              <button
                type="button"
                onClick={onReject}
                className="min-w-[56px] min-h-[56px] px-5 rounded-2xl bg-rose-500 hover:bg-rose-400 text-white font-semibold flex items-center gap-2 transition-colors"
              >
                <PhoneOff className="w-5 h-5" /> Elutasítás
              </button>
              <button
                type="button"
                onClick={onAccept}
                className="min-w-[56px] min-h-[56px] px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-white font-semibold flex items-center gap-2 transition-colors"
              >
                <Phone className="w-5 h-5" /> Felvétel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onToggleMic}
                className={`min-w-[48px] min-h-[48px] p-3.5 rounded-2xl border transition-colors ${
                  micMuted ? 'bg-amber-500/20 border-amber-400/50 text-amber-300' : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                }`}
                aria-label={micMuted ? 'Mikrofon bekapcsolása' : 'Mikrofon némítása'}
              >
                {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              {isVideo && (
                <button
                  type="button"
                  onClick={onToggleCam}
                  className={`min-w-[48px] min-h-[48px] p-3.5 rounded-2xl border transition-colors ${
                    camOff ? 'bg-amber-500/20 border-amber-400/50 text-amber-300' : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                  }`}
                  aria-label={camOff ? 'Kamera bekapcsolása' : 'Kamera kikapcsolása'}
                >
                  {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                </button>
              )}

              <button
                type="button"
                onClick={onHangup}
                className="min-w-[56px] min-h-[48px] px-6 py-3 rounded-2xl bg-rose-500 hover:bg-rose-400 text-white font-semibold flex items-center gap-2 transition-colors"
              >
                <PhoneOff className="w-5 h-5" /> Leteszem
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
