import { createApp, defineAsyncComponent } from "vue";
import { initPostHog, isUntrackedPage } from "./lib/posthog";
import "./style.css";
import "./assets/admin-theme.css";
import { clubMVPEntryRoute, resolveClubDomain } from "./clubDomain";

async function boot() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const lookup = resolveClubDomain(fetch, controller.signal);
    // Only the static shell can overlap tenant resolution. No mount, API
    // calls or tracking until the server has selected the canonical host.
    const fanEntry = /^\/[^/]+\/new\/?$/.test(window.location.pathname);
    const shell = fanEntry ? import("./App.vue") : null;
    shell?.catch(() => {}); // The domain lookup may redirect before we await it.
    const domain = await lookup;
    if (domain && window.location.hostname !== domain.primaryHostname) {
      const destination = new URL(window.location.href);
      destination.protocol = "https:";
      destination.hostname = domain.primaryHostname;
      destination.port = "";
      window.location.replace(destination.href);
      return;
    }
    const mvp = clubMVPEntryRoute(domain, window.location.pathname);
    if (mvp) {
      const { default: ClubMVPView } = await import("./views/ClubMVPView.vue");
      createApp(ClubMVPView, { slug: mvp.clubSlug, matchId: mvp.matchId, customDomain: Boolean(domain) }).mount("#app");
      return;
    }
    // Warm the same dynamic module Vue will use, in parallel with the app
    // shell. App still owns route selection, mounting and the splash fallback.
    if (!domain && fanEntry) {
      void import("./views/FanLiveCento.vue").catch(() => {});
    }
    // Keep the synchronous SPA replay stop hook, without shipping the SDK
    // on a direct visit to an untracked page.
    const [{ default: App }, tracking] = await Promise.all([
      shell ?? import("./App.vue"), isUntrackedPage() ? null : import("posthog-js"),
    ]);
    if (tracking) initPostHog(tracking.default);
    const app = createApp(App);
    app.provide("clubDomain", domain);
    for (const name of ["QrcodeStream", "QrcodeDropZone", "QrcodeCapture"]) {
      app.component(name, defineAsyncComponent(() => import("vue-qrcode-reader").then(module => module[name])));
    }
    app.mount("#app");
  } catch {
    const message = document.createElement("p");
    message.textContent =
      "Portale temporaneamente non disponibile. Riprova tra poco.";
    message.setAttribute("role", "alert");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "Riprova";
    retry.addEventListener("click", () => window.location.reload());
    document.querySelector("#app").replaceChildren(message, retry);
  } finally {
    clearTimeout(timeout);
  }
}
if (
  import.meta.env.DEV &&
  /^\/avatar-studio\/?$/.test(window.location.pathname)
) {
  import("./arena/AvatarStudio.vue").then(({ default: Studio }) =>
    createApp(Studio).mount("#app"),
  );
} else {
  boot();
}
