import { ArrowLeft, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { demoVideoLabel, useText } from "./model";

export function DemoVideo({ onBack }: { onBack: () => void }) {
  const t = useText();
  const player = useRef<HTMLVideoElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const video = player.current;
    heading.current?.focus({ preventScroll: true });
    return () => { video?.pause(); };
  }, []);

  async function play() {
    const video = player.current;
    if (!video) return;
    if (failed) {
      setFailed(false);
      video.load();
    }
    try {
      const playback = video.play();
      video.focus({ preventScroll: true });
      await playback;
    } catch (error) {
      if (player.current === video && !(error instanceof DOMException && error.name === "AbortError")) setFailed(true);
    }
  }

  return <main className="lx-demo-main" aria-labelledby="demo-video-title">
    <header className="lx-demo-heading">
      <h1 id="demo-video-title" ref={heading} tabIndex={-1}>{t(...demoVideoLabel)}</h1>
      <button type="button" data-video-back onClick={onBack}><ArrowLeft size={16} aria-hidden="true"/>
        {t("Back", "返回上一页", "返回上一頁", "Volver")}</button>
    </header>
    <div className="lx-demo-stage">
      <div className="lx-demo-player">
        <video ref={player} src="/media/sales-demo.mp4" poster="/media/sales-demo.jpg" width={1324} height={720}
          aria-labelledby="demo-video-title" playsInline preload="none" controls={started && !failed} tabIndex={started ? 0 : -1}
          onPlay={() => setStarted(true)} onEnded={() => setStarted(false)} onError={() => setFailed(true)}/>
        {failed ? <div className="lx-demo-error">
          <p role="alert">{t("The video could not be played.", "视频暂时无法播放。", "影片暫時無法播放。", "No se pudo reproducir el video.")}</p>
          <button type="button" onClick={play}>{t("Retry", "重试", "重試", "Reintentar")}</button>
        </div> : !started && <button className="lx-demo-play" type="button" onClick={play}
          aria-label={t("Play demo video", "播放演示视频", "播放示範影片", "Reproducir el video")}>
          <Play size={27} fill="currentColor" aria-hidden="true"/>
        </button>}
      </div>
    </div>
  </main>;
}
