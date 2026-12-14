import { getOrCreateDeviceId } from '../deviceId';

const POSTHOG_HOST = 'https://eu.i.posthog.com';

let posthog;
let initFailed = false;

function isNewFanExperience() {
  return typeof window !== 'undefined' && /^\/(?:[^/]+\/)?new(?:\/|$)/.test(window.location.pathname);
}

export function isUntrackedPage() {
  return isNewFanExperience() ||
    (typeof window !== 'undefined' && /^\/admin\/master\/(?:crm|new\/fan-stories)(?:\/|$)/.test(window.location.pathname));
}

export function initPostHog(sdk) {
  if (isUntrackedPage()) {
    stopPostHogOnUntrackedPage();
    return null;
  }
  if (posthog || initFailed) {
    return posthog || null;
  }

  const apiKey = import.meta.env.VITE_POSTHOG_KEY;
  if (!apiKey) {
    if (import.meta.env.DEV) {
      console.warn('[posthog] VITE_POSTHOG_KEY non impostata: PostHog disabilitato.');
    }
    initFailed = true;
    return null;
  }

  try {
    sdk.init(apiKey, {
      api_host: POSTHOG_HOST,
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: false,
      // The SDK can outlive a Vue route change into an untracked area.
      before_send: (event) => isUntrackedPage() ? null : event,
      // Identità persistente (no cookie): il person_id coincide col device_id
      // dell'app (localStorage, stabile tra sessioni). Abilita utenti unici reali
      // e retention/ritornati. Segmentazione torneo via surface/tournament_slug.
      persistence: 'localStorage',
      bootstrap: { distinctID: getOrCreateDeviceId() },
      loaded: (instance) => {
        if (import.meta.env.DEV) {
          instance.debug?.(true);
        }
      },
    });
    posthog = sdk;
    return posthog;
  } catch (error) {
    initFailed = true;
    console.warn('[posthog] init failed', error);
    return null;
  }
}

export function getPostHog() {
  return Boolean(posthog) && !isUntrackedPage() ? posthog : null;
}

export function isPostHogReady() {
  return Boolean(posthog) && !isUntrackedPage();
}

export function stopPostHogForNewExperience() {
  stopPostHogOnUntrackedPage();
}

export function stopPostHogOnUntrackedPage() {
  if (posthog && isUntrackedPage()) posthog.stopSessionRecording?.();
}
