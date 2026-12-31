import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { Button } from "../Buttons";
import {
  addPresetBox, burnAndRedraw, clampBox, MAX_SCREENS, moveScreen, nudgeBox, resizeBox,
  validateScreenFile, type HideBox,
} from "./boxes";
import "./media.css";

interface ScreenItem {
  id: string;
  file: File;
  url: string;
  boxes: HideBox[];
  selectedBoxId: string | null;
}

export interface ScreensProps {
  onText: (text: string) => void;
  disabled?: boolean;
  endpoint?: string;
  /** Pictures pasted, dropped or chosen elsewhere. Each new list is added once. */
  incoming?: File[];
  onTaken?: () => void;
  onClose?: () => void;
}

const STEP = 0.05;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load screenshot."));
    img.src = url;
  });
}

function nextId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function errorMessage(code: string | undefined, status: number): string {
  if (code === "too-many-requests") return "Too many screenshot reads right now. Wait a minute and try again.";
  if (code === "spend-ceiling" || code === "ai-off") return "AI screenshot reading is paused right now.";
  if (code === "no-text") return "We found no readable text in these pictures. Try a clearer one, or type the message.";
  if (code === "unsupported-media-type") return "Use PNG, JPEG, or WebP screenshots.";
  if (code === "body-too-large") return "Screenshots are too large. Keep each under 4 MB.";
  if (status === 0) return "Could not reach the server. Check your connection.";
  return "Could not read these screenshots. Try again or paste the text.";
}

function drawPreview(
  canvas: HTMLCanvasElement | null,
  img: HTMLImageElement,
  boxes: readonly HideBox[],
  selectedId: string | null,
  draft: HideBox | null,
) {
  if (!canvas) return;
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.drawImage(img, 0, 0, width, height);
  for (const box of boxes) {
    const x = Math.round(box.x * width);
    const y = Math.round(box.y * height);
    const w = Math.round(box.w * width);
    const h = Math.round(box.h * height);
    ctx.fillStyle = "#000000";
    ctx.fillRect(x, y, w, h);
    if (box.id === selectedId) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(2, Math.round(width / 300));
      ctx.strokeRect(x, y, w, h);
    }
  }
  if (draft) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(2, Math.round(width / 300));
    const x = Math.round(draft.x * width);
    const y = Math.round(draft.y * height);
    const w = Math.round(draft.w * width);
    const h = Math.round(draft.h * height);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
  }
}

export function Screens({ onText, disabled = false, endpoint = "/api/screens", incoming, onTaken, onClose }: ScreensProps) {
  const panelRef = useRef<HTMLElement>(null);
  const takenRef = useRef<File[] | null>(null);
  const [items, setItems] = useState<ScreenItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draftBox, setDraftBox] = useState<HideBox | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pickerRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState<{ url: string; img: HTMLImageElement } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const urlsRef = useRef<string[]>([]);

  const active = items.find((item) => item.id === activeId) ?? items[0] ?? null;
  const selectedBox = active?.boxes.find((box) => box.id === active.selectedBoxId) ?? null;

  useEffect(() => {
    urlsRef.current = items.map((item) => item.url);
  }, [items]);

  useEffect(() => () => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
  }, []);

  const url = active?.url;
  const boxes = active?.boxes;
  const selectedBoxId = active?.selectedBoxId ?? null;

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    void loadImage(url).then((img) => {
      if (!cancelled) setLoaded({ url, img });
    }).catch(() => {
      if (!cancelled) setError("Could not open that screenshot.");
    });
    return () => { cancelled = true; };
  }, [url]);

  useEffect(() => {
    if (boxes && loaded && loaded.url === url) drawPreview(canvasRef.current, loaded.img, boxes, selectedBoxId, draftBox);
  }, [loaded, url, boxes, selectedBoxId, draftBox]);

  function addFiles(chosen: ArrayLike<File> | null) {
    if (!chosen || !chosen.length) return;
    setError("");
    const added: ScreenItem[] = [];
    let count = items.length;
    for (const file of Array.from(chosen)) {
      const problem = validateScreenFile(file, count);
      if (problem) {
        setError(problem);
        break;
      }
      added.push({ id: nextId("scr"), file, url: URL.createObjectURL(file), boxes: [], selectedBoxId: null });
      count++;
    }
    if (added.length) {
      setItems((prev) => [...prev, ...added]);
      setActiveId((prev) => prev ?? added[0]!.id);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new list of pictures should run this.
  useEffect(() => {
    if (!incoming?.length || takenRef.current === incoming) return;
    takenRef.current = incoming;
    addFiles(incoming);
    panelRef.current?.focus({ preventScroll: true });
    onTaken?.();
  }, [incoming]);

  function updateActive(change: (item: ScreenItem) => ScreenItem) {
    if (!active) return;
    setItems((prev) => prev.map((item) => (item.id === active.id ? change(item) : item)));
  }

  function removeScreen(id: string) {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.url);
      const next = prev.filter((item) => item.id !== id);
      if (activeId === id) setActiveId(next[0]?.id ?? null);
      return next;
    });
  }

  function reorder(index: number, delta: -1 | 1) {
    setItems((prev) => moveScreen(prev, index, delta));
  }

  function pointerPoint(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    };
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (busy || !active) return;
    const pt = pointerPoint(event);
    if (!pt) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = pt;
    setDraftBox(null);
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (!dragStartRef.current) return;
    const pt = pointerPoint(event);
    if (!pt) return;
    setDraftBox(clampBox(dragStartRef.current.x, dragStartRef.current.y, pt.x, pt.y, "draft"));
  }

  function onPointerUp(event: PointerEvent<HTMLCanvasElement>) {
    if (!dragStartRef.current) return;
    const pt = pointerPoint(event);
    if (pt) {
      const box = clampBox(dragStartRef.current.x, dragStartRef.current.y, pt.x, pt.y, nextId("box"));
      if (box) {
        updateActive((item) => ({ ...item, boxes: [...item.boxes, box], selectedBoxId: box.id }));
      }
    }
    dragStartRef.current = null;
    setDraftBox(null);
  }

  function addBox(preset: "top" | "center") {
    const box = addPresetBox(preset, nextId("box"));
    updateActive((item) => ({ ...item, boxes: [...item.boxes, box], selectedBoxId: box.id }));
  }

  function changeSelected(transform: (box: HideBox) => HideBox) {
    if (!selectedBox) return;
    updateActive((item) => ({
      ...item,
      boxes: item.boxes.map((box) => (box.id === selectedBox.id ? transform(box) : box)),
    }));
  }

  function removeSelectedBox() {
    if (!selectedBox) return;
    updateActive((item) => {
      const boxes = item.boxes.filter((box) => box.id !== selectedBox.id);
      return { ...item, boxes, selectedBoxId: boxes[boxes.length - 1]?.id ?? null };
    });
  }

  function undoBox() {
    updateActive((item) => {
      const boxes = item.boxes.slice(0, -1);
      return { ...item, boxes, selectedBoxId: boxes[boxes.length - 1]?.id ?? null };
    });
  }

  function clearBoxes() {
    updateActive((item) => ({ ...item, boxes: [], selectedBoxId: null }));
  }

  function onCanvasKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (!selectedBox || busy) return;
    const resize = event.shiftKey;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      changeSelected((box) => (resize ? resizeBox(box, -STEP, 0) : nudgeBox(box, -STEP, 0)));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      changeSelected((box) => (resize ? resizeBox(box, STEP, 0) : nudgeBox(box, STEP, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      changeSelected((box) => (resize ? resizeBox(box, 0, -STEP) : nudgeBox(box, 0, -STEP)));
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      changeSelected((box) => (resize ? resizeBox(box, 0, STEP) : nudgeBox(box, 0, STEP)));
    } else if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      removeSelectedBox();
    }
  }

  async function send() {
    if (!items.length || busy || disabled) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      for (const [index, item] of items.entries()) {
        const img = await loadImage(item.url);
        const clean = await burnAndRedraw(img, item.boxes, `screen-${index + 1}.png`);
        form.append("files", clean);
      }
      const response = await fetch(endpoint, { method: "POST", referrerPolicy: "same-origin", body: form });
      const data = await response.json().catch(() => null) as { text?: string; error?: string } | null;
      if (!response.ok || typeof data?.text !== "string") {
        setError(errorMessage(data?.error, response.status));
        return;
      }
      for (const item of items) URL.revokeObjectURL(item.url);
      setItems([]);
      setActiveId(null);
      onText(data.text);
    } catch (cause) {
      setError(cause instanceof Error && cause.message.includes("4 MB") ? cause.message : errorMessage(undefined, 0));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="media-box" aria-label="Screenshots" ref={panelRef} tabIndex={-1}>
      <div className="media-head">
        <div>
          <h3>Read text from pictures</h3>
          <p className="quiet">
            Up to 4 PNG, JPEG or WebP pictures, 4 MB each.
          </p>
        </div>
        <Button
          className="line"
          disabled={disabled || busy || items.length >= MAX_SCREENS}
          onClick={() => pickerRef.current?.click()}
        >
          {items.length ? "Add another" : "Choose pictures"}
        </Button>
        {onClose && <Button className="txt" onClick={onClose}>Close</Button>}
        <input
          ref={pickerRef}
          type="file"
          hidden
          multiple
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = "";
          }}
        />
      </div>

      {items.length > 0 && (
        <ol className="media-list" aria-label="Screenshot order">
          {items.map((item, index) => (
            <li key={item.id} className={active?.id === item.id ? "media-item on" : "media-item"}>
              <button
                type="button"
                className="button txt media-pick"
                aria-current={active?.id === item.id ? "true" : undefined}
                onClick={() => setActiveId(item.id)}
              >
                {index + 1}. {item.file.name} ({item.boxes.length} hidden)
              </button>
              <div className="media-row-actions">
                {items.length > 1 && <Button className="txt" disabled={busy || index === 0} onClick={() => reorder(index, -1)}>
                  Move up
                </Button>}
                {items.length > 1 && <Button className="txt" disabled={busy || index === items.length - 1} onClick={() => reorder(index, 1)}>
                  Move down
                </Button>}
                <Button className="txt" disabled={busy} onClick={() => removeScreen(item.id)}>
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {active && (
        <div className="media-editor">
          <p className="quiet">
            Drag on the image to draw a black box, or use the buttons below.
          </p>
          <div className="media-tools" role="group" aria-label="Hide box controls">
            <Button className="line" disabled={busy} onClick={() => addBox("top")}>Hide top bar</Button>
            <Button className="line" disabled={busy} onClick={() => addBox("center")}>Add black box</Button>
            <Button className="txt" disabled={busy || !active.boxes.length} onClick={undoBox}>Undo box</Button>
            <Button className="txt" disabled={busy || !active.boxes.length} onClick={clearBoxes}>Clear boxes</Button>
          </div>

          {selectedBox && (
            <div className="media-tools" role="group" aria-label="Move and size selected box">
              <Button className="txt" disabled={busy} onClick={() => changeSelected((b) => nudgeBox(b, -STEP, 0))}>Move left</Button>
              <Button className="txt" disabled={busy} onClick={() => changeSelected((b) => nudgeBox(b, STEP, 0))}>Move right</Button>
              <Button className="txt" disabled={busy} onClick={() => changeSelected((b) => nudgeBox(b, 0, -STEP))}>Move up</Button>
              <Button className="txt" disabled={busy} onClick={() => changeSelected((b) => nudgeBox(b, 0, STEP))}>Move down</Button>
              <Button className="txt" disabled={busy} onClick={() => changeSelected((b) => resizeBox(b, STEP, 0))}>Wider</Button>
              <Button className="txt" disabled={busy} onClick={() => changeSelected((b) => resizeBox(b, -STEP, 0))}>Narrower</Button>
              <Button className="txt" disabled={busy} onClick={() => changeSelected((b) => resizeBox(b, 0, STEP))}>Taller</Button>
              <Button className="txt" disabled={busy} onClick={() => changeSelected((b) => resizeBox(b, 0, -STEP))}>Shorter</Button>
              <Button className="txt" disabled={busy} onClick={removeSelectedBox}>Remove box</Button>
            </div>
          )}

          <div className="media-stage">
            <canvas
              ref={canvasRef}
              tabIndex={0}
              className="media-canvas"
              aria-label={`Screenshot ${items.findIndex((item) => item.id === active.id) + 1} editor. Use arrow keys to move the selected box.`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onKeyDown={onCanvasKeyDown}
            />
          </div>
        </div>
      )}

      <p className="media-note">Google’s AI reads the text in your pictures. Cover private details first.</p>

      <div className="media-foot">
        <p className="quiet">
          Black boxes cover the image and we remove location data before sending. We store nothing.
        </p>
        <Button variant="primary" disabled={disabled || busy || !items.length} onClick={() => void send()}>
          {busy ? "Reading screenshots..." : "Send these to AI to read"}
        </Button>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
