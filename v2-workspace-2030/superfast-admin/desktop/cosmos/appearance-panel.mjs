(() => {
  const api = window.cosmos;
  const $ = (id) => document.getElementById(id);
  const presets = {
    graphite: {
      preset: "graphite",
      background: "#171717",
      surface: "#242424",
      text: "#d3d6d4",
      accent: "#a5c1aa",
    },
    "soft-dark": {
      preset: "soft-dark",
      background: "#242827",
      surface: "#303733",
      text: "#d4dbd3",
      accent: "#a5beaa",
    },
    "soft-light": {
      preset: "soft-light",
      background: "#e4e7dc",
      surface: "#f2f2e9",
      text: "#303832",
      accent: "#365d43",
    },
  };
  const names = ["background", "surface", "text", "accent"];
  const buttons = [...document.querySelectorAll("[data-appearance-preset]")];
  const rgb = (value) =>
    value
      .slice(1)
      .match(/../g)
      .map((v) => parseInt(v, 16));
  const mix = (a, b, fraction) =>
    "#" +
    rgb(a)
      .map((n, i) =>
        Math.round(n * (1 - fraction) + rgb(b)[i] * fraction)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
  const luminance = (color) => {
    const [r, g, b] = rgb(color).map((v) => {
      const x = v / 255;
      return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const x = luminance(a),
      y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  function backgrounds(value) {
    const { background, surface, text, accent } = value;
    return {
      raised: mix(surface, text, 0.07),
      selected: mix(surface, accent, 0.1),
      sidebar: mix(background, surface, 0.46),
      field: mix(background, surface, 0.45),
    };
  }
  function problem(value) {
    const { background, surface, text, accent } = value;
    if (
      ![background, surface, text, accent].every((v) =>
        /^#[0-9a-f]{6}$/i.test(v),
      )
    )
      return "配色格式无效，请重新选择颜色。";
    const { raised, selected, sidebar, field } = backgrounds(value);
    if (
      [background, surface, raised, field, selected, sidebar].some(
        (c) => contrast(text, c) < 4.5,
      )
    )
      return "文字与背景的对比度太低，请调整背景、卡片或文字颜色。";
    if (
      [background, surface, raised, selected, sidebar].some(
        (c) => contrast(accent, c) < 4.5,
      )
    )
      return "强调色与背景的对比度太低，请调整强调色或背景颜色。";
    return "";
  }
  function apply(value) {
    const root = document.documentElement;
    root.style.setProperty("--bg", value.background);
    root.style.setProperty("--surface", value.surface);
    root.style.setProperty("--ink", value.text);
    root.style.setProperty("--accent", value.accent);
    const bg = backgrounds(value);
    let muted = mix(value.text, value.surface, 0.16);
    if (
      [
        value.background,
        value.surface,
        bg.raised,
        bg.selected,
        bg.sidebar,
        bg.field,
      ].some((c) => contrast(muted, c) < 4.5)
    )
      muted = value.text;
    root.style.setProperty("--muted", muted);
    let ink =
      contrast(value.accent, "#19211b") >= contrast(value.accent, "#f7f7f5")
        ? "#19211b"
        : "#f7f7f5";
    if (contrast(value.accent, ink) < 4.5)
      ink =
        contrast(value.accent, "#000000") >= contrast(value.accent, "#ffffff")
          ? "#000000"
          : "#ffffff";
    root.style.setProperty("--accent-ink", ink);
    const light = luminance(value.text) < luminance(value.surface);
    root.dataset.appearanceScheme = light ? "light" : "dark";
    const surfaces = [
      value.background,
      value.surface,
      bg.raised,
      bg.selected,
      bg.sidebar,
      bg.field,
    ];
    function readableStatus(base, ...badges) {
      const targets = [...surfaces, ...badges];
      for (let step = 0; step <= 20; step++) {
        const color = mix(base, value.text, step / 20);
        if (targets.every((target) => contrast(color, target) >= 4.5))
          return color;
      }
      return light ? "#000000" : "#ffffff";
    }
    root.style.setProperty(
      "--warning",
      readableStatus(
        light ? "#795327" : "#e0c7a2",
        light ? "#f0e8d8" : "#454034",
      ),
    );
    root.style.setProperty(
      "--danger",
      readableStatus(
        light ? "#853c34" : "#e6afa7",
        light ? "#f1e0dc" : "#4c3935",
        light ? "#ead1cb" : "#563d39",
        light ? "#ead1cb" : "#694943",
      ),
    );
    window.dispatchEvent(new Event("cosmos-appearance-change"));
  }
  let saved = { ...presets.graphite },
    draft = { ...saved },
    savedWarning = "",
    actionError = "",
    ready = false,
    busy = false;
  const dirty = () =>
    Boolean(savedWarning) ||
    names.some((key) => saved[key] !== draft[key]) ||
    saved.preset !== draft.preset;
  function render() {
    for (const key of names) {
      $("appearance-" + key).value = draft[key];
      $("appearance-" + key + "-value").textContent = draft[key].toUpperCase();
      $("appearance-" + key).disabled = !ready || busy;
    }
    for (const button of buttons) {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.appearancePreset === draft.preset),
      );
      button.disabled = !ready || busy;
    }
    const invalid = problem(draft);
    const message = invalid || actionError || savedWarning;
    $("appearance-error").textContent = message;
    $("appearance-error").hidden = !message;
    $("appearance-status").textContent = !ready
      ? "正在读取配色…"
      : invalid
        ? "当前颜色尚未预览，请继续调整"
        : dirty()
          ? "正在预览，保存后下次打开仍会使用"
          : "没有待保存的修改";
    $("appearance-save").disabled =
      !ready || busy || Boolean(invalid) || !dirty();
    $("appearance-cancel").disabled = !ready || busy || !dirty();
    $("appearance-default").disabled = !ready || busy;
  }
  function change(value) {
    draft = { ...value };
    actionError = "";
    if (!problem(draft)) apply(draft);
    render();
  }
  for (const button of buttons)
    button.addEventListener("click", () =>
      change(presets[button.dataset.appearancePreset]),
    );
  for (const key of names)
    $("appearance-" + key).addEventListener("input", (event) =>
      change({
        ...draft,
        preset: "custom",
        [key]: event.target.value.toLowerCase(),
      }),
    );
  $("appearance-cancel").addEventListener("click", () => change(saved));
  $("appearance-default").addEventListener("click", () =>
    change(presets.graphite),
  );
  $("appearance-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ready || busy || problem(draft) || !dirty()) return;
    busy = true;
    actionError = "";
    render();
    try {
      const result = await api.appearanceSave({ ...draft });
      saved = { ...result.appearance };
      draft = { ...saved };
      savedWarning = result.warning || "";
      apply(draft);
    } catch (error) {
      actionError = "无法保存配色：" + error.message;
    } finally {
      busy = false;
      render();
    }
  });
  render();
  void (async () => {
    try {
      const result = await api.appearanceGet();
      if (problem(result.appearance)) throw new Error("已保存的配色无效。");
      saved = { ...result.appearance };
      draft = { ...saved };
      savedWarning = result.warning || "";
      apply(draft);
    } catch (error) {
      actionError = "无法读取已保存的配色：" + error.message;
      apply(draft);
    } finally {
      ready = true;
      render();
    }
  })();
})();
