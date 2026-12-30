export function auditLayout() {
  const root = document.documentElement;
  // Quotes inside running text are inline targets, and so are the words in the home page example.
  const controls = [...document.querySelectorAll("button:not(.l-word), input, textarea, a[href], select, summary, [role=button]:not(.quote), [role=tab]")];
  const smallTargets = controls.filter((element) => {
    if (!element.checkVisibility({ visibilityProperty: true })) return false;
    // Clicking anywhere on its label ticks a box, so the label is the target.
    const target = element.matches("[type=checkbox], [type=radio]") && element.closest("label") || element;
    const { width, height } = target.getBoundingClientRect();
    return width < 44 || height < 44;
  }).map((element) => element.getAttribute("aria-label") || element.textContent || element.outerHTML);
  return { width: innerWidth, scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, smallTargets };
}

export function auditContrast() {
  function rgba(value) {
    // color-mix() computes to color(srgb r g b / a), with channels already from 0 to 1.
    const mixed = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/.exec(value);
    if (mixed) return [1, 2, 3, 4].map((index) => Number(mixed[index] ?? 1));
    const match = /^rgba?\(([^)]+)\)$/.exec(value);
    if (!match) throw new Error("Unsupported computed color " + value);
    const [red, green, blue, opacity = 1] = match[1].split(",").map(Number);
    return [red / 255, green / 255, blue / 255, opacity];
  }

  function over([red, green, blue, alpha], background) {
    return [red, green, blue].map((channel, index) => channel * alpha + background[index] * (1 - alpha));
  }

  function luminance(color) {
    const weights = [0.2126, 0.7152, 0.0722];
    return color.reduce((sum, channel, index) =>
      sum + weights[index] * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4), 0);
  }

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const samples = new Map();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (node.textContent.trim()) samples.set(element, node.textContent.trim().slice(0, 75));
  }
  for (const field of document.querySelectorAll("input, textarea")) {
    if (field.value) samples.set(field, field.getAttribute("aria-label") || field.value.slice(0, 75));
  }

  let lowest = Infinity;
  let count = 0;
  const failures = [];
  for (const [element, text] of samples) {
    if (!element.checkVisibility({ visibilityProperty: true })) continue;
    // Under a gradient, text is held to its worst stop: every colour between two stops lies between them.
    let backgrounds = [[1, 1, 1]];
    const layers = [];
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor);
      const stops = /^linear-gradient\(.+\)$/.test(style.backgroundImage) ? style.backgroundImage.match(/(?:rgba?|color)\([^)]+\)/g) : null;
      if ((style.backgroundImage !== "none" && !stops) || style.opacity !== "1") {
        throw new Error("Contrast audit needs a sampler for the background or opacity of " + text);
      }
      layers.unshift({ color: rgba(style.backgroundColor), stops: stops?.map(rgba) });
    }
    for (const { color, stops } of layers) {
      backgrounds = backgrounds.map((base) => over(color, base));
      if (stops) backgrounds = backgrounds.flatMap((base) => stops.map((stop) => over(stop, base)));
    }
    const ratio = Math.min(...backgrounds.map((background) => {
      const foreground = over(rgba(getComputedStyle(element).color), background);
      const light = [luminance(background), luminance(foreground)].sort((a, b) => b - a);
      return (light[0] + 0.05) / (light[1] + 0.05);
    }));
    lowest = Math.min(lowest, ratio);
    count++;
    if (ratio < 4.5) failures.push({ text, ratio });
  }
  return { count, lowest, failures };
}

export function auditReducedMotion() {
  const moving = [];
  const hasDuration = (value) => value.split(",").some((part) => parseFloat(part) > 0);
  for (const element of document.body.querySelectorAll("*")) {
    if (!element.checkVisibility({ visibilityProperty: true })) continue;
    for (const pseudo of [null, "::before", "::after"]) {
      const style = getComputedStyle(element, pseudo);
      if ((style.animationName !== "none" && hasDuration(style.animationDuration)) ||
        (style.transitionProperty !== "none" && hasDuration(style.transitionDuration)) ||
        style.scrollBehavior === "smooth") {
        moving.push(element.tagName + (pseudo ?? ""));
      }
    }
  }
  return {
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    rootScroll: getComputedStyle(document.documentElement).scrollBehavior,
    moving,
  };
}
