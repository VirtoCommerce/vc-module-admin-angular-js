// The ALTCHA widget: it asks our own platform for a task and solves it at once, without a click. No request leaves for a third party.
// The build without inlined workers and styles: both come as files of our own origin, which a strict CSP can allow.
import 'altcha/external';
import 'altcha/altcha.css';
import 'altcha/i18n/all';

const challengeUrl = '/api/captcha/altcha/challenge';

// The algorithm of the tasks our platform issues
globalThis.$altcha.algorithms.set('PBKDF2/SHA-256', () => new Worker(new URL('altcha/workers/pbkdf2', import.meta.url)));

export function renderAltcha(container, challenge, language, callbacks) {
    if (!globalThis.isSecureContext) {
        throw new Error('ALTCHA needs HTTPS: the browser gives no crypto.subtle to a page opened over HTTP');
    }

    const query = new URLSearchParams({ operation: challenge.action || '', siteKey: challenge.siteKey });
    const widget = document.createElement('altcha-widget');
    widget.setAttribute('auto', 'onload');
    // The browser runs WebCrypto in one queue: by default the widget starts a worker per core, which is slower than two
    widget.setAttribute('workers', '2');
    widget.setAttribute('challenge', `${challengeUrl}?${query}`);
    // The widget has Norwegian under its newer code
    widget.setAttribute('language', language === 'no' ? 'nb' : language);
    widget.setAttribute('configuration', JSON.stringify({ humanInteractionSignature: false }));

    widget.addEventListener('verified', event => callbacks.onToken(event.detail.payload));
    widget.addEventListener('statechange', event => {
        if (event.detail.state === 'error') {
            callbacks.onError();
        }
    });
    widget.addEventListener('expired', callbacks.onExpired);

    container.append(widget);

    return () => widget.remove();
}
