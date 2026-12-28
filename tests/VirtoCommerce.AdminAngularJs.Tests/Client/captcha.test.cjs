const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const webRoot = path.resolve(__dirname, '../../../src/VirtoCommerce.AdminAngularJs.Web/Content/wwwroot/js');

const settle = () => new Promise(resolve => setImmediate(resolve));

const $q = Object.assign(executor => new Promise(executor), {
    resolve: value => Promise.resolve(value),
    reject: reason => Promise.reject(reason),
    when: value => Promise.resolve(value),
    defer() {
        const deferred = {};
        deferred.promise = new Promise((resolve, reject) => Object.assign(deferred, { resolve, reject }));
        return deferred;
    },
});

// The interceptor and the real dialog service over fakes; answers holds the platform's answers to the repeated requests
function createApp(answers = []) {
    const factories = new Map();
    const app = new Proxy({}, {
        get: (_, method) => (...args) => {
            if (method === 'factory') factories.set(args[0], args[1]);
            return app;
        },
    });
    const sent = [];
    const dialogs = [];
    const turnstileOptions = [];
    const children = [];
    const container = { innerHTML: '' };
    const focused = [];
    const window = {
        location: { origin: 'https://platform.example', search: '', hash: '' },
        turnstile: { render: (_, options) => turnstileOptions.push(options), remove() {} },
    };
    const document = {
        activeElement: null, body: { children }, addEventListener() {}, removeEventListener() {},
        createElement: () => ({ remove() {} }),
        head: { appendChild: script => script.onload() },
    };
    const theme = { dark: false };
    const context = vm.createContext({
        angular: { module: () => app, noop() {}, extend: Object.assign, isFunction: value => typeof value === 'function' },
        window, document, URL, URLSearchParams,
    });
    for (const file of ['common/urlHelper.js', 'app/security/services/captcha.js']) {
        vm.runInContext(fs.readFileSync(path.join(webRoot, file), 'utf8'), context);
    }

    const services = {
        $q,
        $rootScope: { $new: () => ({ $evalAsync: callback => callback(), $destroy() {} }) },
        $compile: () => scope => {
            const node = {
                querySelector: selector => selector === '.vc-captcha__widget' ? container : { focus: () => focused.push(selector) },
            };
            dialogs.push(scope);
            return { 0: node, remove() { scope.removed = true; } };
        },
        $document: { find: () => ({ append() {} }) },
        $timeout: callback => callback(),
        $translate: { use: () => 'en' },
        $http(config) {
            sent.push(config);
            const answer = answers.shift();
            return answer ? interceptor.responseError({ ...answer, config }) : Promise.resolve({ status: 200, config });
        },
        'platformWebApp.themeService': { isDark: () => theme.dark },
    };
    const $injector = { get: name => services[name] };
    services.$injector = $injector;
    const create = name => {
        const factory = factories.get(name);
        return factory.at(-1)(...factory.slice(0, -1).map(dependency => {
            assert.ok(services[dependency], `no fake for ${dependency}`);
            return services[dependency];
        }));
    };
    services['platformWebApp.urlHelper'] = create('platformWebApp.urlHelper');
    services['platformWebApp.captchaChallengeService'] = create('platformWebApp.captchaChallengeService');
    const interceptor = create('platformWebApp.captchaInterceptor');
    return { interceptor, sent, dialogs, turnstileOptions, theme, focused };
}

const refusal = (code, provider = 'Simulator') => ({
    status: 403,
    data: { code, captcha: { provider, siteKey: 'key', action: 'sign-in' } },
});
const refused = (code, url = 'connect/token') => ({ ...refusal(code), config: { url, data: 'a=1', headers: { Accept: 'json' } } });

test('a refused request is repeated with the token, the same body and headers', async () => {
    const app = createApp();
    const result = app.interceptor.responseError(refused('captcha_required'));
    await settle();
    app.dialogs[0].pass();
    assert.equal((await result).status, 200);
    assert.equal(app.sent.length, 1);
    assert.equal(app.sent[0].data, 'a=1');
    assert.equal(app.sent[0].headers.Accept, 'json');
    assert.match(app.sent[0].headers['X-Captcha-Token'], /^pass:/);
});

test('the request is repeated only once, also when the token is refused', async () => {
    const app = createApp([refusal('CAPTCHA_INVALID')]);
    const result = assert.rejects(app.interceptor.responseError(refused('CAPTCHA_REQUIRED')), error => error.data.code === 'CAPTCHA_INVALID');
    await settle();
    app.dialogs[0].pass();
    await result;
    assert.equal(app.sent.length, 1);
    assert.equal(app.dialogs.length, 1);
});

test('a closed check rejects with the refusal and sends nothing', async () => {
    const app = createApp();
    const rejection = refused('CAPTCHA_REQUIRED');
    const result = assert.rejects(app.interceptor.responseError(rejection), error => error === rejection);
    await settle();
    app.dialogs[0].cancel();
    await result;
    assert.equal(app.sent.length, 0);
});

for (const [name, rejection] of [
    ['an unavailable provider', refused('CAPTCHA_UNAVAILABLE')],
    ['another origin', refused('CAPTCHA_REQUIRED', 'https://other.example/api')],
    ['another origin without a scheme', refused('CAPTCHA_REQUIRED', '//other.example/api')],
]) {
    test(`${name}: no check and no repeat`, async () => {
        const app = createApp();
        await assert.rejects(app.interceptor.responseError(rejection), error => error === rejection);
        assert.equal(app.dialogs.length, 0);
        assert.equal(app.sent.length, 0);
    });
}

test('the platform by its full address is its own', async () => {
    const app = createApp();
    const result = app.interceptor.responseError(refused('CAPTCHA_REQUIRED', 'https://platform.example/api/x'));
    await settle();
    app.dialogs[0].pass();
    await result;
    assert.equal(app.sent.length, 1);
});

test('two refusals at once: the second check opens after the first one is done', async () => {
    const app = createApp();
    const first = app.interceptor.responseError(refused('CAPTCHA_REQUIRED', 'api/first'));
    const second = app.interceptor.responseError(refused('CAPTCHA_REQUIRED', 'api/second'));
    await settle();
    assert.equal(app.dialogs.length, 1);
    app.dialogs[0].pass();
    await first;
    await settle();
    assert.equal(app.dialogs.length, 2);
    assert.equal(app.dialogs[0].removed, true);
    app.dialogs[1].pass();
    await second;
    assert.deepEqual(app.sent.map(config => config.url), ['api/first', 'api/second']);
});

for (const dark of [true, false]) {
    test(`the widget follows the back office theme: ${dark ? 'dark' : 'light'}`, async () => {
        const app = createApp();
        app.theme.dark = dark;
        const rejection = { ...refused('CAPTCHA_REQUIRED'), ...refusal('CAPTCHA_REQUIRED', 'Turnstile') };
        const result = app.interceptor.responseError(rejection);
        await settle();
        assert.equal(app.turnstileOptions[0].theme, dark ? 'dark' : 'light');
        app.turnstileOptions[0].callback('token');
        await result;
    });
}

test('try again keeps the focus in the dialog', async () => {
    const app = createApp();
    const rejection = { ...refused('CAPTCHA_REQUIRED'), ...refusal('CAPTCHA_REQUIRED', 'Turnstile') };
    const result = assert.rejects(app.interceptor.responseError(rejection));
    await settle();
    app.dialogs[0].retry();
    assert.equal(app.focused.at(-1), '.vc-captcha__messages');
    app.dialogs[0].cancel();
    await result;
});
