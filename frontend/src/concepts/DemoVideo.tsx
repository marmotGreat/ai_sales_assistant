"use client";

import { Activity, ArrowDown, ArrowLeft, ArrowRight, BarChart3, Boxes, ChevronRight, ClipboardList, FileText, Film, FolderOpen, Grid2X2, Inbox, List, Play, ScanLine, SquareDashed } from "lucide-react";
import { useContext, useEffect, useRef, useState, type MouseEvent } from "react";
import { demoVideoLabel, labels, LocaleContext, useText, type Text } from "./model";
import { tourModules } from "./tourContent";
import { TourScenarioChapter } from "./TourScenarioChapter";
import { tourScenarios } from "./tourScenarios";
import styles from "./ProductTour.module.css";

const icons = { home: Inbox, projects: FolderOpen, tasks: ScanLine, room: SquareDashed, needs: ClipboardList, suppliers: Boxes, quotes: FileText, dashboard: BarChart3, logs: Activity };
const chapterKeys = ["overview", "scene-1", "scene-2", "scene-3", "scene-4"];
const videoLabel: Text = ["Overview video", "总览视频", "總覽影片", "Vídeo de resumen"];

function ModuleDetails({ item }: { item: typeof tourModules[number] }) {
  const t = useText();
  return <dl className={styles.fields}>
    <div><dt>{t("Key features", "主要功能", "主要功能", "Funciones principales")}</dt><dd>{t(...item.features)}</dd></div>
    <div><dt>{t("For sales", "对销售的帮助", "對業務的幫助", "Para ventas")}</dt><dd>{t(...item.sales)}</dd></div>
    <div><dt>{t("For administrators", "对管理员的帮助", "對管理員的幫助", "Para administración")}</dt><dd>{t(...item.admin)}</dd></div>
  </dl>;
}

function ModuleGuide() {
  const t = useText();
  const [selected, select] = useState(tourModules[0]);
  const [all, showAll] = useState(false);
  return <section className={styles.modules} aria-labelledby="tour-modules">
    <div className={styles.sectionHead}><h2 id="tour-modules">{t("Platform modules", "平台模块", "平台模組", "Módulos de la plataforma")}</h2>
      <button type="button" className={styles.textButton} aria-expanded={all} onClick={() => showAll(!all)}>
        {all ? t("Compact view", "收起全部", "收合全部", "Vista compacta") : t("Expand all", "展开全部", "展開全部", "Ver todos")}<List size={15}/></button></div>
    {all ? <div className={styles.readingList}>{tourModules.map(item => {
      const Icon = icons[item.key];
      return <article key={item.key}><header><span className={styles.tileIcon}><Icon size={18}/></span><div>
        <h3>{t(...labels[item.key])}</h3><p>{t(...item.definition)}</p></div></header><ModuleDetails item={item}/></article>;
    })}</div> : <>
      <div className={styles.tiles}>{tourModules.map(item => {
        const Icon = icons[item.key];
        return <button type="button" key={item.key} data-tour-module={item.key} className={styles.tile}
          aria-pressed={selected.key === item.key} aria-controls="tour-detail" onClick={() => select(item)}>
          <span className={styles.tileIcon}><Icon size={18}/></span><span className={styles.tileWords}>
            <strong>{t(...labels[item.key])}</strong><span>{t(...item.definition)}</span></span></button>;
      })}</div>
      <article id="tour-detail" className={styles.detail} aria-live="polite" aria-labelledby="tour-detail-name">
        <h3 id="tour-detail-name">{t(...labels[selected.key])}</h3><ModuleDetails item={selected}/>
      </article>
    </>}
  </section>;
}

function OverviewFilm() {
  const t = useText(), player = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { const video = player.current; return () => { video?.pause(); }; }, []);
  async function play() {
    const video = player.current;
    if (!video) return;
    if (failed) video.load();
    setFailed(false);
    try { await video.play(); video.focus({ preventScroll: true }); }
    catch (error) {
      if (player.current === video && !(error instanceof DOMException && error.name === "AbortError")) setFailed(true);
    }
  }
  return <section id="tour-film" className={styles.filmSection} aria-labelledby="tour-film-title">
    <h2 id="tour-film-title">{t(...videoLabel)}</h2>
    <div className={styles.player} data-playing={started}>
      <video ref={player} src="/media/sales-demo.mp4?v=overview-20261202" width={1986} height={1080} playsInline
        preload="none" aria-labelledby="tour-film-title" tabIndex={started ? 0 : -1} controls={started && !failed}
        onPlay={() => setStarted(true)} onEnded={() => setStarted(false)} onError={() => setFailed(true)}/>
      {failed ? <div className={styles.error}><p role="alert">{t("The video could not be played.", "视频暂时无法播放。", "影片暫時無法播放。", "No se pudo reproducir el vídeo.")}</p>
        <button type="button" onClick={play}>{t("Retry", "重试", "重試", "Reintentar")}</button></div>
        : !started && <button className={styles.cover} type="button" onClick={play}>
          <span className={styles.playCircle}><Play size={23} fill="currentColor"/></span>
          <span className={styles.coverTitle}>{t("Play overview", "播放总览", "播放總覽", "Reproducir resumen")}</span><span className={styles.time}>0:25</span>
        </button>}
    </div>
  </section>;
}

function currentChapter() { return Math.max(0, chapterKeys.indexOf(window.location.hash.slice(1))); }

export function DemoVideo({ onBack }: { onBack?: () => void }) {
  const t = useText(), [chapter, setChapter] = useState(0);
  const locale = useContext(LocaleContext);
  const scenario = tourScenarios[chapter];
  const heading = useRef<HTMLHeadingElement>(null);
  const chapterNames = chapterKeys.map((_, i) => i ? t("Scenario", "场景", "情境", "Escenario") + " " + i : t("Overview", "总览", "總覽", "Resumen"));
  const title = scenario ? scenario.copy[locale].title : chapter ? chapterNames[chapter] : t(...demoVideoLabel);
  useEffect(() => {
    const sync = () => setChapter(currentChapter());
    sync();
    window.addEventListener("hashchange", sync); window.addEventListener("popstate", sync);
    return () => { window.removeEventListener("hashchange", sync); window.removeEventListener("popstate", sync); };
  }, []);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [chapter]);
  useEffect(() => {
    const element = heading.current;
    if (!scenario || !element) return;
    const text = document.createRange();
    text.selectNodeContents(element);
    function fitTitle() {
      if (!element || !element.isConnected) return;
      element.style.removeProperty("font-size");
      const available = element.clientWidth;
      const width = text.getBoundingClientRect().width;
      if (available > 0 && width > available) {
        const size = parseFloat(getComputedStyle(element).fontSize);
        element.style.fontSize = Math.floor(size * (available - 1) / width * 10) / 10 + "px";
      }
    }
    fitTitle();
    const observer = new ResizeObserver(fitTitle);
    observer.observe(element.parentElement!);
    document.fonts.addEventListener("loadingdone", fitTitle);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fitTitle);
      element.style.removeProperty("font-size");
    };
  }, [scenario, title]);
  function choose(i: number) {
    const url = new URL(window.location.href);
    url.hash = i ? chapterKeys[i] : "";
    if (url.href !== location.href) history.replaceState(history.state, "", url);
    setChapter(i); window.scrollTo(0, 0);
  }
  function follow(e: MouseEvent<HTMLAnchorElement>, i: number) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault(); choose(i);
  }
  return <main className={styles.tour} aria-labelledby="tour-title">
    <aside className={styles.rail}><div className={styles.sticky}>
      <h2 id="tour-directory">{t("Chapters", "章节目录", "章節目錄", "Capítulos")}</h2>
      <nav className={styles.chapters} aria-labelledby="tour-directory">{chapterKeys.map((key,i) => {
        const Icon = i ? Film : Grid2X2;
        return <a key={key} href={"#" + key} onClick={e => follow(e,i)} aria-current={chapter === i ? "page" : undefined}>
          <Icon size={17}/><span>{chapterNames[i]}</span>{chapter === i && <ChevronRight className={styles.trailing} size={15}/>}</a>;
      })}</nav>
      <label className={styles.mobileChapters}><List size={17}/>{t("Chapters", "章节目录", "章節目錄", "Capítulos")}
        <select value={chapter} onChange={event => choose(Number(event.target.value))}>{chapterNames.map((name,i) => <option key={i} value={i}>{name}</option>)}</select></label>
    </div></aside>
    <div className={styles.content}>
      <header className={styles.intro} data-scenario={scenario ? true : undefined}><div><h1 ref={heading} id="tour-title" tabIndex={-1}>{title}</h1>
        {!chapter && <p>{t("Follow a customer inquiry from the first email to a checked, ready-to-send quote.", "从一封客户询价邮件开始，看销售如何核对商品、确认库存，直到生成可发送的报价单。", "從一封客戶詢價郵件開始，看業務如何核對商品、確認庫存，直到產生可寄送的報價單。", "Sigue una consulta desde el primer correo del cliente hasta una cotización revisada y lista para enviar.")}</p>}</div>
        {onBack && <button type="button" data-video-back onClick={onBack}><ArrowLeft size={15}/>{t("Back", "返回上一页", "返回上一頁", "Volver")}</button>}</header>
      {chapter === 0 ? <><button type="button" className={styles.jump} onClick={() => {
        const videoCover = document.getElementById("tour-film");
        videoCover?.scrollIntoView({block:"start"}); videoCover?.querySelector<HTMLElement>("button,video[controls]")?.focus({preventScroll:true});
      }}><Play size={14}/>{t("Watch overview", "观看总览视频", "觀看總覽影片", "Ver el resumen")}<ArrowDown size={13}/></button>
        <ModuleGuide/><OverviewFilm/></> : scenario ? <TourScenarioChapter key={chapter} scenario={scenario} locale={locale}/> :
        <section className={styles.pending}><span className={styles.pendingIcon}><Film size={23}/></span><div>
          <h2>{t("Scenario coming soon", "场景内容准备中", "情境內容準備中", "Escenario en preparación")}</h2>
          <p>{t("The customer’s task, steps, outcome and video will appear here.", "本章将介绍客户的任务、操作步骤和解决的问题，并配上演示视频。", "本章將介紹客戶的任務、操作步驟與解決的問題，並附上示範影片。", "Aquí encontrarás la tarea del cliente, los pasos, el resultado y el vídeo.")}</p></div></section>}
      <nav className={styles.pager} aria-label={t("Browse chapters","切换章节","切換章節","Cambiar de capítulo")}>
        {chapter > 0 && <a href={"#" + chapterKeys[chapter-1]} onClick={e=>follow(e,chapter-1)}><ArrowLeft size={15}/>{chapterNames[chapter-1]}</a>}
        {chapter < chapterKeys.length-1 && <a className={styles.next} href={"#"+chapterKeys[chapter+1]} onClick={e=>follow(e,chapter+1)}>{t("Next","下一章","下一章","Siguiente")} · {chapterNames[chapter+1]}<ArrowRight size={15}/></a>}
      </nav>
    </div>
  </main>;
}
