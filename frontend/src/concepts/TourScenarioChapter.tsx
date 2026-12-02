import { Play } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { langNames, locales, useText, type Locale } from "./model";
import inquiryToQuote from "../../../shared/tour-scenario-one.json";
import "./tour-scenario.css";

type ScenarioStep = { text: string; condition?: string; followUp?: string[] };
type ScenarioCopy = {
  title: string;
  introHeading: string;
  introduction: string;
  stepsHeading: string;
  steps: ScenarioStep[];
  benefitsHeading: string;
  benefits: string[];
  videoHeading: string;
};

export type TourScenario = {
  copy: Record<Locale, ScenarioCopy>;
  mediaDir: string;
  movie: string;
};

export const inquiryToQuoteScenario: TourScenario = {
  copy: inquiryToQuote,
  mediaDir: "/media/scenario-1",
  movie: "inquiry-to-quote.mp4",
};

function selectSubtitles(player: HTMLVideoElement | null, locale: Locale) {
  if (!player) return;
  for (const track of Array.from(player.textTracks)) {
    track.mode = track.language === locale ? "showing" : "disabled";
  }
}

export function TourScenarioChapter({ scenario, locale }: { scenario: TourScenario; locale: Locale }) {
  const copy = scenario.copy[locale];
  const t = useText();
  const film = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const videoTitle = useId();
  const videoId = useId();

  useEffect(() => {
    const player = film.current;
    return () => { player?.pause(); };
  }, [scenario]);

  useEffect(() => {
    selectSubtitles(film.current, locale);
  }, [locale, scenario]);

  async function watch() {
    const player = film.current;
    if (!player) return;
    player.scrollIntoView({ block: "center" });
    player.focus({ preventScroll: true });
    if (failed) player.load();
    try { await player.play(); }
    catch (error) {
      if (film.current === player && !(error instanceof DOMException && error.name === "AbortError")) setFailed(true);
    }
  }

  return <article className="tour-scenario-story">
    <header>
      <h2>{copy.introHeading}</h2>
      <p>{copy.introduction}</p>
      <button type="button" className="tour-scenario-watch" aria-controls={videoId} onClick={watch}>
        <Play size={15} aria-hidden="true"/>{copy.videoHeading}
      </button>
    </header>
    <section>
      <h2>{copy.stepsHeading}</h2>
      <ol className="tour-scenario-steps">
        {copy.steps.map((step, index) => <li key={index}>
          <p>{step.text}</p>
          {step.followUp && <div className="tour-scenario-branch">
            <h3>{step.condition}</h3>
            <ul>{step.followUp.map((line, i) => <li key={i}>{line}</li>)}</ul>
          </div>}
        </li>)}
      </ol>
    </section>
    <section>
      <h2>{copy.benefitsHeading}</h2>
      <ul className="tour-scenario-benefits">{copy.benefits.map((item, i) => <li key={i}>{item}</li>)}</ul>
    </section>
    <section>
      <h2 id={videoTitle}>{copy.videoHeading}</h2>
      <video id={videoId} key={scenario.mediaDir} ref={film} className="tour-scenario-film" aria-labelledby={videoTitle}
        controls playsInline preload="none" poster={scenario.mediaDir + "/poster.jpg"}
        onLoadedMetadata={event => selectSubtitles(event.currentTarget, locale)}
        src={scenario.mediaDir + "/" + scenario.movie} onError={() => setFailed(true)} onPlaying={() => setFailed(false)}>
        {locales.map(language => <track key={language} kind="subtitles" srcLang={language}
          label={langNames[language]} src={scenario.mediaDir + "/" + language + ".vtt"}
          default={language === locale}/>)}
        <a href={scenario.mediaDir + "/" + scenario.movie}>{copy.videoHeading}</a>
      </video>
      {failed && <p role="alert">
        {t("The video could not be played.", "视频暂时无法播放。", "影片暫時無法播放。", "No se pudo reproducir el vídeo.")}{" "}
        <a href={scenario.mediaDir + "/" + scenario.movie}>
          {t("Open video file", "打开视频文件", "開啟影片檔案", "Abrir el archivo de vídeo")}
        </a>
      </p>}
    </section>
  </article>;
}
