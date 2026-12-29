const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const webRoot = path.resolve(__dirname, '../../../src/VirtoCommerce.AdminAngularJs.Web/Content/wwwroot/js');

function createExternalSignIn(returnUrl) {
    const factories = new Map();
    let run;
    const app = new Proxy({}, {
        get: (_, method) => (...args) => {
            if (method === 'factory') factories.set(args[0], args[1]);
            if (method === 'run') run = args[0];
            return app;
        },
    });
    const window = {
        location: {
            origin: 'https://platform.example',
            search: returnUrl ? `?ReturnUrl=${encodeURIComponent(returnUrl)}` : '',
            hash: '#!/login',
            href: 'https://platform.example/#!/login',
        },
    };
    const context = vm.createContext({
        angular: { module: () => app },
        _: { each: (list, iteratee) => list.forEach(iteratee) },
        window, URL, URLSearchParams,
    });
    vm.runInContext(fs.readFileSync(path.join(webRoot, 'common/urlHelper.js'), 'utf8'), context);
    const urlHelper = factories.get('platformWebApp.urlHelper').at(-1)();
    vm.runInContext(fs.readFileSync(path.join(webRoot, 'app/security/security.js'), 'utf8'), context);

    const extensions = new Map();
    const dependencies = {
        '$transitions': { onBefore() {} },
        '$window': window,
        'platformWebApp.mainMenuService': { addMenuItem() {} },
        'platformWebApp.metaFormsService': { registerMetaFields() {} },
        'platformWebApp.widgetService': { registerWidget() {} },
        'platformWebApp.externalSignInStorage': { set() {} },
        'platformWebApp.signInMethodService': {
            onSignInMethodsLoaded: callback => callback([{ name: 'AzureAD', kind: 'External' }]),
            extendSignInMethod: (name, extension) => extensions.set(name, extension),
        },
        'platformWebApp.urlHelper': urlHelper,
    };
    run.at(-1)(...run.slice(0, -1).map(name => dependencies[name] || {}));

    return {
        window,
        signIn: () => extensions.get('AzureAD').signIn(),
    };
}

test('external sign-in keeps the OAuth authorization request to continue after sign-in', () => {
    const returnUrl = '/connect/authorize?response_type=code&client_id=mcp-client&state=opaque';
    const externalSignIn = createExternalSignIn(returnUrl);
    externalSignIn.signIn();
    assert.equal(externalSignIn.window.location.href, `externalsignin?authenticationType=AzureAD&returnUrl=${encodeURIComponent(returnUrl)}`);
});

for (const returnUrl of [undefined, '/api/platform/security/users', 'https://other.example/connect/authorize', '//other.example/connect/authorize', '/connect/authorize#unexpected']) {
    test(`external sign-in drops an unrelated return URL: ${returnUrl}`, () => {
        const externalSignIn = createExternalSignIn(returnUrl);
        externalSignIn.signIn();
        assert.equal(externalSignIn.window.location.href, 'externalsignin?authenticationType=AzureAD');
    });
}
