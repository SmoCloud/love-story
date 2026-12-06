import { useCallback, useEffect, useRef, useState } from 'react';
import LiteYouTubeEmbed from 'react-lite-youtube-embed';
import 'react-lite-youtube-embed/dist/LiteYouTubeEmbed.css';
import type { VideoSlide } from './Slide';

/* eslint-disable no-unused-vars -- These parameter names and the Window augmentation define the YouTube API types. */
interface YouTubePlayer {
	playVideo(): void;
	pauseVideo(): void;
	setVolume(volume: number): void;
	getVolume(): number;
	isMuted(): boolean;
	unMute(): void;
	getPlayerState(): number;
	destroy(): void;
}

interface YouTubePlayerEvent {
	target: YouTubePlayer;
	data: number;
}

interface YouTubeApi {
	Player: new (iframe: HTMLIFrameElement, options: {
		events: {
			onReady: (event: YouTubePlayerEvent) => void;
			onStateChange: (event: YouTubePlayerEvent) => void;
			onError: (event: YouTubePlayerEvent) => void;
		};
	}) => YouTubePlayer;
}

declare global {
	interface Window {
		YT?: YouTubeApi;
		onYouTubeIframeAPIReady?: () => void;
	}
}
/* eslint-enable no-unused-vars */

let apiPromise: Promise<YouTubeApi> | undefined;

function loadYouTubeApi(): Promise<YouTubeApi> {
	if (window.YT?.Player) return Promise.resolve(window.YT);
	apiPromise ??= new Promise<YouTubeApi>((resolve, reject) => {
		const script = document.createElement('script');
		const previousCallback = window.onYouTubeIframeAPIReady;
		const cleanup = () => {
			window.clearTimeout(timeout);
			if (window.onYouTubeIframeAPIReady === onReady) {
				window.onYouTubeIframeAPIReady = previousCallback;
			}
		};
		const fail = () => {
			cleanup();
			script.remove();
			reject(new Error('Could not load the YouTube player API.'));
		};
		const onReady = () => {
			cleanup();
			if (window.YT?.Player) resolve(window.YT);
			else reject(new Error('YouTube player API is unavailable.'));
			previousCallback?.();
		};
		const timeout = window.setTimeout(fail, 15000);
		window.onYouTubeIframeAPIReady = onReady;
		script.src = 'https://www.youtube.com/iframe_api';
		script.onerror = fail;
		document.head.appendChild(script);
	}).catch((error: unknown) => {
		apiPromise = undefined;
		throw error;
	});
	return apiPromise;
}

function getYouTubeVideoId(url: string): string {
	const parsed = new URL(url);
	let id: string | null = null;

	if (parsed.hostname === 'youtu.be') {
		id = parsed.pathname.slice(1);
	} else if (parsed.hostname === 'youtube.com' || parsed.hostname === 'www.youtube.com') {
		id = parsed.pathname.startsWith('/shorts/')
			? parsed.pathname.slice('/shorts/'.length)
			: parsed.pathname === '/watch' ? parsed.searchParams.get('v') : null;
	}

	if (!id || !/^[\w-]{11}$/.test(id)) {
		throw new Error(`Invalid YouTube video URL: ${url}`);
	}
	return id;
}

const playerParams = { controls: 0, playsinline: 1 };

export default function VideoEmbed({ url, caption, aspect, alternate = false }: Pick<VideoSlide, 'url' | 'caption' | 'aspect'> & { alternate?: boolean }) {
	const containerRef = useRef<HTMLDivElement>(null);
	const iframeRef = useRef<HTMLIFrameElement>(null);
	const playerRef = useRef<YouTubePlayer | null>(null);
	const [activated, setActivated] = useState(false);
	const [ready, setReady] = useState(false);
	const [playing, setPlaying] = useState(false);
	const [volume, setVolume] = useState(100);
	const [error, setError] = useState('');
	const onIframeAdded = useCallback(() => setActivated(true), []);

	useEffect(() => {
		if (!activated) return;
		let disposed = false;
		let player: YouTubePlayer | undefined;
		const timeout = window.setTimeout(() => {
			if (!disposed) setError('YouTube controls could not be loaded. Please refresh the page.');
		}, 15000);

		loadYouTubeApi().then((api) => {
			if (disposed) return;
			if (!iframeRef.current) throw new Error('YouTube player iframe is unavailable.');
			player = new api.Player(iframeRef.current, {
				events: {
					onReady: ({ target }) => {
						if (disposed) return;
						window.clearTimeout(timeout);
						playerRef.current = target;
						setVolume(target.isMuted() ? 0 : target.getVolume());
						setPlaying(target.getPlayerState() === 1);
						setReady(true);
						setError('');
					},
					onStateChange: ({ data }) => {
						if (!disposed && data !== 3) setPlaying(data === 1);
					},
					onError: ({ data }) => {
						if (disposed) return;
						window.clearTimeout(timeout);
						setReady(false);
						setError(`YouTube could not play this video (error ${data}).`);
					},
				},
			});
		}).catch((reason: unknown) => {
			if (disposed) return;
			window.clearTimeout(timeout);
			console.error('Failed to initialize YouTube controls:', reason);
			setError('YouTube controls could not be loaded. Please refresh the page.');
		});

		return () => {
			disposed = true;
			window.clearTimeout(timeout);
			playerRef.current = null;
			player?.destroy();
		};
	}, [activated]);

	const togglePlayback = () => {
		if (!activated) {
			containerRef.current?.querySelector<HTMLButtonElement>('.lty-playbtn')?.click();
		} else if (playing) {
			playerRef.current?.pauseVideo();
		} else {
			playerRef.current?.playVideo();
		}
	};

	const changeVolume = (value: number) => {
		setVolume(value);
		playerRef.current?.setVolume(value);
		if (value > 0) playerRef.current?.unMute();
	};

	return (
		<>
			<div ref={containerRef} className="video-embed">
				<LiteYouTubeEmbed
					ref={iframeRef}
					id={getYouTubeVideoId(url)}
					title={caption}
					wrapperClass={`yt-lite ${alternate ? 'slide-image-alt' : 'slide-image'}`}
					aspectWidth={aspect[0]}
					aspectHeight={aspect[1]}
					style={{ aspectRatio: `${aspect[0]} / ${aspect[1]}` }}
					params={playerParams}
					enableJsApi
					onIframeAdded={onIframeAdded}
					lazyLoad
				/>
			</div>
			<div
				className="video-controls"
				onMouseDown={(event) => event.stopPropagation()}
				onTouchStart={(event) => event.stopPropagation()}
			>
				<button
					type="button"
					onClick={togglePlayback}
					disabled={activated && !ready}
					aria-label={`${playing ? 'Pause' : 'Play'} ${caption}`}
				>
					{playing ? 'Pause' : 'Play'}
				</button>
				<label>
					Volume
					<input
						type="range"
						min="0"
						max="100"
						value={volume}
						onChange={(event) => changeVolume(Number(event.target.value))}
						disabled={!ready}
						aria-label={`Volume for ${caption}`}
					/>
				</label>
			</div>
			{error && <p className="video-error" role="alert">{error}</p>}
		</>
	);
}
