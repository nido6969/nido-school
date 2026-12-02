import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Maximize,
  Minimize,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

const ASPECT = 2106 / 1489; // rendered page height / width (A4)
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
const block = (e: { preventDefault: () => void }) => e.preventDefault();

export function HandbookViewer({ slug, title }: { slug: string; title: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(0);
  const [error, setError] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [baseW, setBaseW] = useState(700);
  const [current, setCurrent] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const canFullscreen = typeof document !== "undefined" && document.fullscreenEnabled;

  const openSession = useCallback(async () => {
    const res = await fetch(`/api/handbook/${slug}/session`, {
      method: "POST",
      credentials: "same-origin",
    });
    if (!res.ok) throw new Error("session");
    return ((await res.json()) as { pages: number }).pages;
  }, [slug]);

  useEffect(() => {
    openSession()
      .then(setPages)
      .catch(() => setError(true));
  }, [openSession]);

  // One retry with a fresh session if the cookie expired mid-read.
  const fetchPage = useCallback(
    async (n: number) => {
      const get = () => fetch(`/api/handbook/${slug}/${n}`, { credentials: "same-origin" });
      let res = await get();
      if (res.status === 403) {
        await openSession();
        res = await get();
      }
      if (!res.ok) throw new Error("page");
      return URL.createObjectURL(await res.blob());
    },
    [slug, openSession],
  );

  // Responsive base width
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setBaseW(Math.max(260, Math.min(900, el.clientWidth - 24))),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Current page from scroll position
  const onScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const mid = el.getBoundingClientRect().top + el.clientHeight / 3;
    const nodes = el.querySelectorAll<HTMLElement>("[data-page]");
    for (const node of nodes) {
      if (node.getBoundingClientRect().bottom > mid) {
        setCurrent(Number(node.dataset.page));
        return;
      }
    }
  }, []);

  const goTo = useCallback((n: number) => {
    scrollerRef.current
      ?.querySelector(`[data-page="${n}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const changeZoom = useCallback((dir: 1 | -1) => {
    const el = scrollerRef.current;
    const ratio = el ? el.scrollTop / el.scrollHeight : 0;
    setZoom((z) => {
      const i = ZOOMS.indexOf(z);
      return ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, i + dir))];
    });
    requestAnimationFrame(() => {
      if (el) el.scrollTop = ratio * el.scrollHeight;
    });
  }, []);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Block save/print/view-source shortcuts while the viewer is open; zoom shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ["s", "p", "u"].includes(e.key.toLowerCase())) {
        e.preventDefault();
      } else if (e.key === "+" || e.key === "=") changeZoom(1);
      else if (e.key === "-") changeZoom(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [changeZoom]);

  const toggleFullscreen = () =>
    document.fullscreenElement ? document.exitFullscreen() : rootRef.current?.requestFullscreen();

  const btn =
    "inline-flex h-9 min-w-9 items-center justify-center rounded-md px-2 text-white transition hover:bg-white/15 disabled:opacity-40 disabled:hover:bg-transparent";

  return (
    <div
      ref={rootRef}
      className="hb-viewer fixed inset-0 z-[100] flex flex-col bg-[#e9e4d6] select-none"
      onContextMenu={block}
      onDragStart={block}
      onCopy={block}
      onCut={block}
      style={{ WebkitTouchCallout: "none", userSelect: "none" }}
    >
      <style>{`@media print { .hb-viewer { display: none !important; } }`}</style>

      <div className="flex items-center gap-1 bg-[#636B2F] px-2 py-1.5 sm:gap-3 sm:px-4">
        <Link
          to="/programs-environments"
          className={`${btn} gap-1.5 font-serif text-sm font-bold`}
          aria-label="Back to Programs & Environments"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Back</span>
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-body text-sm font-bold text-white sm:text-base">
          {title}
        </h1>

        <div className="flex items-center text-white">
          <button
            className={btn}
            disabled={current <= 1}
            onClick={() => goTo(current - 1)}
            aria-label="Previous page"
          >
            <ChevronUp className="h-5 w-5" />
          </button>
          <span className="min-w-[3.5rem] text-center font-serif text-sm tabular-nums">
            {pages ? `${current} / ${pages}` : "–"}
          </span>
          <button
            className={btn}
            disabled={current >= pages}
            onClick={() => goTo(current + 1)}
            aria-label="Next page"
          >
            <ChevronDown className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center text-white">
          <button
            className={btn}
            disabled={zoom === ZOOMS[0]}
            onClick={() => changeZoom(-1)}
            aria-label="Zoom out"
          >
            <ZoomOut className="h-5 w-5" />
          </button>
          <button
            className={`${btn} hidden font-serif text-sm tabular-nums sm:inline-flex`}
            onClick={() => setZoom(1)}
            aria-label="Reset zoom"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            className={btn}
            disabled={zoom === ZOOMS[ZOOMS.length - 1]}
            onClick={() => changeZoom(1)}
            aria-label="Zoom in"
          >
            <ZoomIn className="h-5 w-5" />
          </button>
        </div>

        {canFullscreen && (
          <button
            className={btn}
            onClick={toggleFullscreen}
            aria-label={fullscreen ? "Exit full screen" : "Full screen"}
          >
            {fullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
          </button>
        )}
      </div>

      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-auto scroll-smooth [scrollbar-gutter:stable]"
      >
        {error ? (
          <p className="p-10 text-center font-serif text-[#333]">
            The handbook could not be loaded. Please refresh and try again.
          </p>
        ) : (
          <div className="mx-auto flex w-max min-w-full flex-col items-center gap-4 px-3 py-4">
            {Array.from({ length: pages }, (_, i) => (
              <HandbookPage
                key={i}
                n={i + 1}
                width={baseW * zoom}
                fetchPage={fetchPage}
                root={scrollerRef}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function HandbookPage({
  n,
  width,
  fetchPage,
  root,
}: {
  n: number;
  width: number;
  fetchPage: (n: number) => Promise<string>;
  root: React.RefObject<HTMLDivElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [src, setSrc] = useState<string>();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), {
      root: root.current,
      rootMargin: "1500px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    if (!near || started.current) return;
    started.current = true;
    fetchPage(n)
      .then(setSrc)
      .catch(() => setFailed(true));
  }, [near, n, fetchPage]);

  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);

  return (
    <div
      ref={ref}
      data-page={n}
      className="relative shrink-0 bg-white shadow-md"
      style={{ width, height: width * ASPECT }}
    >
      {/* Only keep the decoded image mounted near the viewport to limit memory on phones. */}
      {src && near && (
        <img
          src={src}
          alt={`Page ${n}`}
          draggable={false}
          className="h-full w-full object-contain"
        />
      )}
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center font-serif text-sm text-[#666]">
          Page {n} could not be loaded
        </p>
      )}
      {/* Transparent shield so the image is not directly right-click / long-press savable. */}
      <div className="absolute inset-0" />
    </div>
  );
}
