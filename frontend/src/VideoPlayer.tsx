import { useEffect, useId, useRef, useState } from 'react';
import Hls from 'hls.js/light';
import { useQuery } from '@tanstack/react-query';
import { api, apiUrl, getAccessToken, safeUrl, fetchResource, refreshAuthentication } from './api';
import type { Media, Material } from './types';
import { ErrorBox, Loading } from './ui';
import { t } from './i18n';
import { Keyboard } from 'lucide-react';
import {
  nextRate,
  playbackRates,
  saveRate,
  savedRate,
  seekTarget,
  shortcutAction,
  type PlayerAction,
} from './playerShortcuts';

export default function VideoPlayer({
  src,
  initialTime = 0,
  onSave,
  onPlayback,
  onPosition,
  seekTo,
  captions = [],
}: {
  captions?: Material[];
  src: string;
  initialTime?: number;
  onSave?: (seconds: number) => void;
  onPlayback?: (seconds: number, playing: boolean) => void;
  onPosition?: (seconds: number) => void;
  seekTo?: { seconds: number; nonce: number };
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const [rate, setRate] = useState(savedRate);
  const speedId = useId();
  const [feedback, setFeedback] = useState<{ text: string; nonce: number } | null>(null);
  const [tracks, setTracks] = useState<{ src: string; label: string; language: string }[]>([]);
  const [captionError, setCaptionError] = useState(false);
  const captionKey = JSON.stringify(captions);
  useEffect(() => {
    let live = true;
    const urls: string[] = [];
    setCaptionError(false);
    setTracks([]);
    void Promise.all(
      captions.map(async (m) => {
        let blob: Blob;
        if (m.url.startsWith('/api/v1/media/resources/')) blob = await fetchResource(m.url);
        else {
          const response = await fetch(safeUrl(m.url) || '', { credentials: 'omit' });
          if (!response.ok) throw new Error(t('player.captionLoadFailed'));
          blob = await response.blob();
        }
        if (blob.size > 1024 * 1024) throw new Error(t('player.captionTooLarge'));
        const url = URL.createObjectURL(new Blob([blob], { type: 'text/vtt' }));
        urls.push(url);
        if (!live) {
          URL.revokeObjectURL(url);
          return null;
        }
        return { src: url, label: m.title, language: m.language || 'tr' };
      }),
    )
      .then((items) => {
        if (live) setTracks(items.filter((x): x is NonNullable<typeof x> => x !== null));
      })
      .catch(() => {
        if (live) setCaptionError(true);
      });
    return () => {
      live = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
    // Each caption change reloads tracks, independently of progress polling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [captionKey]);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const url = src.startsWith('/api/') ? apiUrl(src) : safeUrl(src);
  const absolute = url ? new URL(url, window.location.origin) : undefined;
  const apiOrigin = new URL(apiUrl('/'), window.location.origin).origin;
  const mediaId =
    absolute?.origin === apiOrigin
      ? absolute.pathname.match(/^\/api\/v1\/media\/([\w-]+)\/manifest\.m3u8$/)?.[1]
      : undefined;
  const media = useQuery({
    queryKey: ['playback-media', mediaId],
    queryFn: ({ signal }) => api<Media>(`/media/${mediaId}`, { signal }),
    enabled: !!mediaId,
    refetchInterval: (q) => (q.state.data?.status === 'PROCESSING' ? 3000 : false),
  });
  const waiting = !!mediaId && (media.isPending || media.data?.status === 'PROCESSING');
  const ready = !mediaId || media.data?.status === 'READY';
  const save = useRef(onSave);
  save.current = onSave;
  const playback = useRef(onPlayback);
  playback.current = onPlayback;
  const position = useRef(onPosition);
  position.current = onPosition;
  const lastReport = useRef(0);
  const lastPosition = useRef(-1);
  function report(video: HTMLVideoElement, playing: boolean) {
    lastReport.current = performance.now();
    playback.current?.(video.currentTime, playing);
  }
  useEffect(() => {
    if (seekTo && ref.current && Number.isFinite(ref.current.duration))
      ref.current.currentTime = Math.min(Math.max(0, seekTo.seconds), ref.current.duration);
  }, [seekTo]);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    setError(null);
    if (!ready) return;
    const url = src.startsWith('/api/') ? apiUrl(src) : safeUrl(src);
    if (!url) {
      setError(new Error(t('player.invalidUrl')));
      return;
    }
    const absolute = new URL(url, window.location.origin);
    const apiOrigin = new URL(apiUrl('/'), window.location.origin).origin;
    const protectedMedia =
      absolute.origin === apiOrigin && absolute.pathname.startsWith('/api/v1/media/');
    const restore = () => {
      if (initialTime > 0)
        video.currentTime = Math.min(
          initialTime,
          Number.isFinite(video.duration) ? Math.max(0, video.duration - 1) : initialTime,
        );
    };
    video.addEventListener('loadedmetadata', restore, { once: true });
    let hls: Hls | undefined;
    let refreshing = false;
    if (/\.m3u8(?:\?|$)/i.test(url)) {
      if (
        protectedMedia &&
        window.MediaSource &&
        !MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E"')
      ) {
        setError(new Error(t('player.noH264')));
        video.removeEventListener('loadedmetadata', restore);
        return;
      }
      if (Hls.isSupported()) {
        hls = new Hls({
          xhrSetup(xhr, requestUrl) {
            const target = new URL(requestUrl, window.location.origin);
            const token = getAccessToken();
            if (
              token &&
              target.origin === apiOrigin &&
              target.pathname.startsWith('/api/v1/media/')
            )
              xhr.setRequestHeader('Authorization', `Bearer ${token}`);
          },
        });
        hls.loadSource(url);
        hls.attachMedia(video);
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal && data.response?.code === 401 && !refreshing) {
            refreshing = true;
            void refreshAuthentication()
              .then((ok) => {
                if (ok) {
                  hls?.startLoad();
                } else {
                  window.dispatchEvent(new Event('lms:unauthorized'));
                  setError(new Error(t('player.sessionEnded')));
                }
              })
              .catch(() => setError(new Error(t('player.refreshFailed'))))
              .finally(() => {
                refreshing = false;
              });
            return;
          }
          if (data.fatal)
            setError(
              new Error(
                data.response?.code === 403
                  ? t('player.mustEnroll')
                  : data.response?.code === 401
                    ? t('player.signInAgain')
                    : t('player.loadFailed'),
              ),
            );
        });
      } else if (!protectedMedia && video.canPlayType('application/vnd.apple.mpegurl'))
        video.src = url;
      else setError(new Error(t('player.noHls')));
    } else video.src = url;
    return () => {
      hls?.destroy();
      video.removeEventListener('loadedmetadata', restore);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
    // A lesson change, not a progress query refresh, creates a new player.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, ready, attempt]);
  const failure =
    mediaId && media.data?.status === 'FAILED' ? new Error(t('player.processingFailed')) : null;
  const visibleError = (mediaId ? media.error : null) || failure || error;
  const playable = !waiting && !visibleError;

  // A reload of the media element resets playbackRate to defaultPlaybackRate, so set both.
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.defaultPlaybackRate = rate;
    video.playbackRate = rate;
  }, [rate, src, ready, attempt]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 900);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  function changeRate(next: number) {
    setRate(next);
    saveRate(next);
    setFeedback({ text: t('player.speedValue', { rate: next }), nonce: Date.now() });
  }

  function run(action: PlayerAction, video: HTMLVideoElement) {
    const say = (text: string) => setFeedback({ text, nonce: Date.now() });
    switch (action.type) {
      case 'toggle':
        if (video.paused) {
          if (video.ended) video.currentTime = 0;
          void video.play().catch(() => {});
        } else video.pause();
        break;
      case 'seek':
        video.currentTime = seekTarget(video.currentTime, action.seconds, video.duration);
        say(action.seconds < 0 ? t('player.feedbackBack') : t('player.feedbackForward'));
        break;
      case 'mute':
        video.muted = !video.muted;
        say(video.muted ? t('player.feedbackMuted') : t('player.feedbackUnmuted'));
        break;
      case 'fullscreen':
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        else void wrapper.current?.requestFullscreen?.().catch(() => {});
        break;
      case 'captions': {
        const track = video.textTracks[0];
        if (!track) break;
        track.mode = track.mode === 'showing' ? 'hidden' : 'showing';
        say(
          track.mode === 'showing'
            ? t('player.feedbackCaptionsOn')
            : t('player.feedbackCaptionsOff'),
        );
        break;
      }
      case 'rate':
        changeRate(nextRate(video.playbackRate, action.direction));
        break;
    }
  }

  useEffect(() => {
    if (!playable) return;
    const onKey = (event: KeyboardEvent) => {
      const video = ref.current;
      if (!video || event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const action = shortcutAction({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        targetTag: target?.tagName,
        targetEditable: target?.isContentEditable,
        insidePlayer: !!target && !!wrapper.current?.contains(target),
      });
      if (!action) return;
      event.preventDefault();
      run(action, video);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // run/changeRate only read refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playable]);
  return (
    <div className="video-player" ref={wrapper}>
      {waiting &&
        (media.data?.status === 'PROCESSING' ? (
          <p role="status" className="notice">
            {t('player.processing')}
          </p>
        ) : (
          <Loading />
        ))}
      {visibleError && (
        <ErrorBox
          error={visibleError}
          retry={() => {
            setError(null);
            setAttempt((value) => value + 1);
            if (mediaId) void media.refetch();
          }}
        />
      )}
      {captionError && (
        <p role="status" className="notice warning">
          {t('player.captionFailed')}
        </p>
      )}
      <div className="video-stage" hidden={waiting || !!visibleError}>
        <video
          ref={ref}
          controls
          playsInline
          preload="metadata"
          onPlay={(e) => report(e.currentTarget, true)}
          onPause={(e) => {
            report(e.currentTarget, false);
            save.current?.(Math.floor(e.currentTarget.currentTime));
          }}
          onEnded={(e) => {
            report(e.currentTarget, false);
            save.current?.(Math.floor(e.currentTarget.currentTime));
          }}
          onSeeking={(e) => report(e.currentTarget, false)}
          onSeeked={(e) => report(e.currentTarget, !e.currentTarget.paused)}
          onTimeUpdate={(e) => {
            const video = e.currentTarget;
            const current = Math.floor(video.currentTime);
            if (current !== lastPosition.current) {
              lastPosition.current = current;
              position.current?.(current);
            }
            if (!video.paused && !video.seeking && performance.now() - lastReport.current >= 5000)
              report(video, true);
          }}
          onError={() => setError(new Error(t('player.playFailed')))}
        >
          {tracks.map((t, i) => (
            <track
              key={t.src}
              kind="captions"
              label={t.label}
              srcLang={t.language}
              src={t.src}
              default={i === 0}
            />
          ))}
        </video>
        {feedback && (
          <span className="player-feedback" key={feedback.nonce} aria-hidden="true">
            {feedback.text}
          </span>
        )}
      </div>
      {playable && (
        <div className="player-toolbar">
          <span className="player-speed">
            <label htmlFor={speedId}>{t('player.speed')}</label>
            <select
              id={speedId}
              value={rate}
              onChange={(e) => changeRate(Number(e.target.value))}
              title={t('player.speedNote')}
            >
              {playbackRates.map((value) => (
                <option key={value} value={value}>
                  {t('player.speedValue', { rate: value })}
                </option>
              ))}
            </select>
          </span>
          <details className="player-shortcuts">
            <summary>
              <Keyboard size={16} aria-hidden="true" /> {t('player.shortcuts')}
            </summary>
            <dl>
              <dt>
                <kbd>Space</kbd> / <kbd>K</kbd>
              </dt>
              <dd>{t('player.keyToggle')}</dd>
              <dt>
                <kbd>←</kbd> / <kbd>J</kbd>
              </dt>
              <dd>{t('player.keyBack')}</dd>
              <dt>
                <kbd>→</kbd> / <kbd>L</kbd>
              </dt>
              <dd>{t('player.keyForward')}</dd>
              <dt>
                <kbd>M</kbd>
              </dt>
              <dd>{t('player.keyMute')}</dd>
              <dt>
                <kbd>F</kbd>
              </dt>
              <dd>{t('player.keyFullscreen')}</dd>
              <dt>
                <kbd>C</kbd>
              </dt>
              <dd>{t('player.keyCaptions')}</dd>
              <dt>
                <kbd>&lt;</kbd> / <kbd>&gt;</kbd>
              </dt>
              <dd>{t('player.keySpeed')}</dd>
            </dl>
            <p className="muted">{t('player.speedNote')}</p>
          </details>
        </div>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {feedback?.text}
      </p>
    </div>
  );
}
