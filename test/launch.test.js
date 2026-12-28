/** @jest-environment jsdom */

const tags = () => Array.from(document.querySelectorAll("wx-open-launch-app"));
const extInfos = () => tags().map((tag) => tag.getAttribute("extinfo"));

beforeEach(() => {
  jest.resetModules();
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  window.wx = {
    config: jest.fn(),
    ready: jest.fn(),
    error: jest.fn(),
    updateTimelineShareData: jest.fn(),
  };
});

afterEach(() => {
  document.body.replaceChildren();
  document.getElementById("mazey-launch-app-mask-style")?.remove();
  window.history.replaceState(null, "", "/");
  for (const key of Object.keys(window)) {
    if (key.startsWith("LAUNCH_APP_")) delete window[key];
  }
  delete window.wx;
  jest.restoreAllMocks();
});

async function start(options = {}) {
  const createLaunchApp = require("../lib/index.cjs.js");
  const configured = new Promise((resolve) =>
    window.wx.ready.mockImplementation(resolve),
  );
  const app = createLaunchApp({
    serviceAccountAppId: "wx-service",
    openPlatformMobileAppId: "wx-mobile",
    weixinJsSdkTicket: "mock-ticket",
    launchContainerQuery: ".launch",
    extInfo: "base",
    ...options,
  });
  app.start({});
  const ready = await configured;
  ready();
  return app;
}

test("each button resolves its own extInfo without changing the default", async () => {
  document.body.innerHTML = `
    <div class="launch" data-launch-app-ext-info="custom"></div>
    <div class="launch"></div>
  `;
  await start();
  expect(extInfos()).toEqual([ "custom", "base" ]);
});

test("new buttons use the configured default on later updates", async () => {
  document.body.innerHTML = `
    <div data-launch-app-ext-info="outer">
      <div data-launch-app-ext-info="inner" data-launch-app-key="item">
        <div class="launch" data-launch-app-ext-info=""></div>
      </div>
    </div>
  `;
  const app = await start({ canContinuousUpdating: true });
  expect(tags()[0].id).toBe(
    "mazey-launch-app-btn-prefix-mazey-launch-app-tag-item",
  );
  document.body.insertAdjacentHTML("beforeend", "<div class=\"launch\"></div>");
  app.update({});
  expect(extInfos()).toEqual([ "inner", "base" ]);
});

test("preserves literal attribute values and styled template HTML", async () => {
  document.body.innerHTML = "<div class=\"launch\"></div>";
  const extInfo = "it's a&b";
  await start({
    extInfo,
    launchBtnText: "Open<br>App",
    launchBtnStyle: "top:1px;",
  });
  const [ tag ] = tags();
  expect(tag.getAttribute("appid")).toBe("wx-mobile");
  expect(tag.getAttribute("extinfo")).toBe(extInfo);
  const template = tag.querySelector("script");
  expect(template.type).toBe("text/wxtag-template");
  expect(template.textContent).toContain("background:transparent;");
  expect(template.textContent).toContain("top:1px;");
  expect(template.textContent).toContain("Open<br>App");
});

test.each([ "[", ".launch:eq(0)" ])(
  "invalid CSS %s skips rendering but not sharing",
  async (selector) => {
    document.body.innerHTML =
      "<div class=\"launch\" data-launch-app-error-link=\"#help\"></div>";
    const error = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const timeline = {
      title: "Title",
      link: "https://example.com",
      imgUrl: "",
    };
    const app = await start({
      launchContainerQuery: selector,
      canFireErrorLinkDirectly: () => true,
      updateTimelineShareDataOptions: timeline,
    });
    app.update({});
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("launchContainerQuery"),
      selector,
    );
    expect(window.wx.updateTimelineShareData).toHaveBeenCalledWith(timeline);
    expect(document.querySelector("wx-open-launch-app, a")).toBeNull();
  },
);

test.each([ "", " \t ", ".absent" ])(
  "quietly skips empty or unmatched selectors: %s",
  async (selector) => {
    const error = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    await start({
      launchContainerQuery: selector,
      canFireErrorLinkDirectly: () => true,
    });
    expect(error).not.toHaveBeenCalled();
    expect(tags()).toHaveLength(0);
  },
);

test("updates keep one tag per button when earlier buttons change", async () => {
  document.body.innerHTML = `
    <div class="launch"></div>
    <div class="launch" data-launch-app-ext-info="original"></div>
  `;
  const app = await start({ canContinuousUpdating: true });
  const original = tags()[1];
  document.body.firstElementChild.remove();
  app.update({});
  expect(tags()).toEqual([ original ]);

  document.body.insertAdjacentHTML(
    "afterbegin",
    `
    <div class="launch" data-launch-app-ext-info="new"></div>
    <div class="launch" data-launch-app-key="0"></div>
  `,
  );
  app.update({});
  expect(extInfos()).toEqual([ "new", "base", "original" ]);
  expect(tags()[2]).toBe(original);
  expect(new Set(tags().map((tag) => tag.id)).size).toBe(3);
});

test("a new explicit key can coexist with an earlier auto-assigned index", async () => {
  document.body.innerHTML = "<div class=\"launch\"></div>";
  const app = await start({ canContinuousUpdating: true });
  document.body.insertAdjacentHTML(
    "beforeend",
    `
    <div class="launch" data-launch-app-key="0"></div>
    <div class="launch" data-launch-app-key="0"></div>
  `,
  );
  app.update({});
  app.update({});
  expect(tags()).toHaveLength(2);
  expect(tags()[0].id).not.toBe(tags()[1].id);
});

test("spaces in a key do not stop rendering the rest of the batch", async () => {
  document.body.innerHTML = `
    <div class="launch" data-launch-app-key=" summer sale "></div>
    <div class="launch" data-launch-app-key="summer%20sale"></div>
    <div class="launch" data-launch-app-key="   "></div>
    <div class="launch" data-launch-app-key="next"></div>
  `;
  const app = await start({ canContinuousUpdating: true });
  app.update({});
  expect(tags()).toHaveLength(4);
  for (const tag of tags()) expect(tag.id).not.toMatch(/\s/);
});

test("duplicate keys and updates do not repeat tags or click listeners", async () => {
  document.body.innerHTML = `
    <div class="launch" data-launch-app-key="same"></div>
    <div class="launch" data-launch-app-key="same"></div>
  `;
  const launchReady = jest.fn();
  const launchBtnClick = jest.fn();
  const app = await start({
    canContinuousUpdating: true,
    launchReady,
    launchBtnClick,
  });
  app.update({});
  expect(tags()).toHaveLength(1);
  expect(launchReady).toHaveBeenCalledTimes(1);
  const [ tag ] = tags();
  tag.dispatchEvent(new Event("ready"));
  tag.dispatchEvent(new CustomEvent("launch", { detail: { extInfo: "base" } }));
  tag.click();
  expect(launchBtnClick.mock.calls).toEqual([ [] ]);
});

test("direct fallback checks only children and needs a local or inherited link", async () => {
  document.body.innerHTML = `
    <section data-launch-app-error-link="#parent">
      <div class="launch"><span><i class="open"></i></span></div>
      <div class="launch" data-launch-app-error-link="#local"></div>
      <div class="launch"><button class="open"></button></div>
    </section>
    <div class="launch"></div>
  `;
  const app = await start({
    openPlatformMobileAppId: "",
    launchBtnClassName: "open",
    launchErrorLink: "#global",
    canFireErrorLinkDirectly: () => true,
  });
  app.update({});
  const links = document.querySelectorAll(".launch > a.open");
  expect(Array.from(links, (a) => a.getAttribute("href"))).toEqual([
    "#parent",
    "#local",
  ]);
});

test.each([ "open active", "open:active", "" ])(
  "fallback styling and updates with classes %j",
  async (classes) => {
    document.body.innerHTML = `
    <div class="launch" data-launch-app-error-link="#open"></div>
  `;
    const app = await start({
      openPlatformMobileAppId: "",
      launchBtnClassName: classes,
      launchBtnStyle: "top:2px",
      canFireErrorLinkDirectly: () => true,
    });
    app.update({});
    const links = document.querySelectorAll(".launch > a");
    expect(links).toHaveLength(1);
    if (classes) expect(links[0].className).toBe(classes);
    const style = getComputedStyle(links[0]);
    expect(style.top).toBe("2px");
    expect(style.position).toBe("absolute");
  },
);

test("an empty prefix does not hide unrelated WeChat tags on error", async () => {
  document.body.innerHTML = `
    <wx-open-launch-app id="host"></wx-open-launch-app>
    <div class="launch"></div>
  `;
  await start({ genTagPrefixStr: "" });
  const [ host, generated ] = tags();
  generated.dispatchEvent(new CustomEvent("error"));
  expect(generated.style.display).toBe("none");
  expect(host.style.display).toBe("");
});

test("showing the overlay before the body exists does not throw", async () => {
  const app = await start();
  const body = document.body;
  body.remove();
  try {
    expect(app.LAUNCH_APP_SHOW_WEIXIN_TO_BROWSER).not.toThrow();
  } finally {
    document.documentElement.appendChild(body);
  }
  app.LAUNCH_APP_SHOW_WEIXIN_TO_BROWSER();
  expect(document.querySelector(".mazey-launch-app-mask")).not.toBeNull();
});

test("launch errors hide tags, choose the right link and reuse a dismissible mask", async () => {
  document.body.innerHTML = `
    <section data-launch-app-error-link="#inherited"><div class="launch"></div></section>
    <div class="launch"></div>
  `;
  const app = await start({
    canShowWeixinToBrowser: true,
    launchErrorLink: "#default",
  });
  const [ first, second ] = tags();
  first.dispatchEvent(new CustomEvent("error"));
  expect(location.hash).toBe("#inherited");
  expect(first.style.display).toBe("none");
  expect(second.style.display).toBe("none");
  const mask = document.querySelector(".mazey-launch-app-mask");
  mask.style.display = "flex";
  mask.querySelector("img").click();
  expect(mask.style.display).toBe("none");
  second.dispatchEvent(new CustomEvent("error"));
  expect(location.hash).toBe("#default");
  expect(mask.style.display).toBe("flex");
  app.destroy();
  app.LAUNCH_APP_SHOW_WEIXIN_TO_BROWSER();
  expect(document.querySelectorAll(".mazey-launch-app-mask")).toHaveLength(1);
  mask.click();
  expect(mask.style.display).toBe("none");
});
