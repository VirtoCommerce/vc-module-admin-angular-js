const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const loaderPath = path.resolve(__dirname, '../../../src/VirtoCommerce.AdminAngularJs.Web/Content/wwwroot/scripts/platformWebApp.pluginLoader.js');

for (const manifestStatus of [200, 500]) {
    test(`AngularJS starts once when it is ready before the loader finishes, manifest status ${manifestStatus}`, async () => {
        // Arrange
        const page = createPage(manifestStatus);

        // Act
        page.deferBootstrap();
        await page.runLoader();

        // Assert
        assert.equal(page.bootstrapCount, 1);
    });

    test(`AngularJS starts once when it is ready after the loader finishes, manifest status ${manifestStatus}`, async () => {
        // Arrange
        const page = createPage(manifestStatus);

        // Act
        await page.runLoader();
        page.deferBootstrap();

        // Assert
        assert.equal(page.bootstrapCount, 1);
    });
}

function createPage(manifestStatus) {
    const page = { bootstrapCount: 0 };

    const angular = {
        element() {
            return {
                injector() {
                    return page.bootstrapCount > 0 ? {} : undefined;
                },
            };
        },
    };

    const context = vm.createContext({
        window: { angular },
        document: {},
        console: {
            error() {
            },
        },
        async fetch() {
            return {
                ok: manifestStatus === 200,
                status: manifestStatus,
                async json() {
                    return { plugins: [] };
                },
            };
        },
    });

    // Repeats the end of bootstrap() in angular.js for a page with NG_DEFER_BOOTSTRAP!
    page.deferBootstrap = () => {
        angular.resumeBootstrap = () => {
            page.bootstrapCount++;
        };

        if (typeof angular.resumeDeferredBootstrap === 'function') {
            angular.resumeDeferredBootstrap();
        }
    };

    page.runLoader = async () => {
        vm.runInContext(fs.readFileSync(loaderPath, 'utf8'), context);

        await new Promise((resolve) => {
            setImmediate(resolve);
        });
    };

    return page;
}
